/* modules/synth.js — sample-level sound design: pure DSP on plain arrays */
/**
 * Reel.synth — sound made sample by sample, in JavaScript, before any AudioContext exists. Every function is pure: the same
 * arguments give the same Float32 samples, bit for bit, in node and in every browser (no Web Audio node is involved, and
 * the only randomness is the seeded Reel.rng). That makes a synth buffer something a test can compare by its bytes.
 *
 * A BUFFER is { sr, channels: [Float32Array, …] } — sr samples per second, one array per channel, all the same length.
 *
 *   generators (options → a new buffer; sr default 48000, channels default 1, gain the peak-ish level, 0…1)
 *     additive({ f, partials, dur, env, gain })        a tone from sine partials: partials [1, 0.5, 0.3] (harmonic amplitudes)
 *                                                      or [{ ratio, amp, phase, decay }]; env { attack, release, decay } or
 *                                                      [[t, level], …] (linear between the points)
 *     noise({ color, filter, dur, seed, env, gain })   white | pink | brown noise, optionally through filter() below
 *     sub({ f, pulse, dur, harmonics, env, gain })     a sine sub-bass (+ its octave at `harmonics`, so phones hear it);
 *                                                      pulse: a rate in Hz, or { rate, depth (0…1), decay (s) }
 *     swell({ f, notes, dur, from, to, curve, gain })  a band-limited saw chord (notes: ratios to f) rising through a
 *                                                      low-pass that opens from `from` to `to` Hz, its level climbing as
 *                                                      u^curve, ending in a short release
 *     shepard({ partials, dur, direction, base, octaves, loop, gain, seed })   the endless rise (or fall): `partials`
 *                                                      octave-spaced sines under a raised-cosine window over log-frequency
 *                                                      that glide `octaves` octaves in `dur`. loop: true closes it: the
 *                                                      sample after the last one is the first one again (to ~1e-7), so
 *                                                      loop(buffer, n) and a looping AudioBufferSource never click
 *     step({ surface, weight, scuff })                 one footstep: heel and toe on hard wood tile snow gravel sand wet grass
 *     rustle({ fabric, amount })                       cloth moving: cotton denim wool silk coat knit
 *     roomtone({ place })                              a place's own sound: room lab street studio wind water rain void
 *   operations (buffers → a new buffer; nothing is changed in place)
 *     cut(buffer, t0, t1, { zeroCross, search, fade })   seconds t0…t1; zeroCross moves each edge to the nearest rising
 *                                                      zero crossing within `search` s (default 0.01)
 *     loop(buffer, n)                                  n bit-identical repeats, end to end
 *     mix(a, b, …)                                     the sum; an item may be { buffer, at (s), gain }
 *     gain(buffer, k | { db })                         ×k, or by decibels
 *     fade(buffer, { in, out, shape })                 seconds; shape 'linear' (default) | 'sine' | 'exp'
 *     filter(buffer, { type, f, q, gain })             an RBJ biquad: lowpass highpass bandpass notch peaking lowshelf
 *                                                      highshelf allpass; f in Hz, or a sweep [[t, Hz], …] (log between)
 *     normalize(buffer, { peak = -1 } | { rms })       to a peak (dBFS) or an RMS level (dBFS)
 *     room(buffer, { rt60, damp, wet, predelay, slap })   a short room (combs + allpasses): a stereo buffer with its tail
 *     seamless(buffer, xfade)                          a loopable buffer: the last `xfade` s crossfaded (equal power)
 *                                                      into the head, then cut off — for noise beds that must loop
 *   data
 *     make({ type, …options })                         a generator named by `type` (what `sound:` beds and cues write)
 *     check(spec, where)                               → [problem lines] for a synth spec, '' when it is good
 *     closure(buffer, next)                            |first sample − `next`| (max over channels): how well a loop closes
 *     TYPES, OPTIONS                                   the generator names and the options each takes
 */
(function (root) {
  'use strict';
  const R = root.Reel;
  const TAU = Math.PI * 2,
    SR = 48000,
    quote = v => JSON.stringify(v),
    num = v => typeof v === 'number' && isFinite(v),
    dB = v => Math.pow(10, v / 20);

  // ── buffers ───────────────────────────────────────────────────────────────
  /** A silent buffer of n samples. */
  function buffer(n, channels = 1, sr = SR) {
    const ch = [];
    for (let c = 0; c < channels; c++) ch.push(new Float32Array(Math.max(0, Math.round(n))));
    return { sr, channels: ch };
  }
  const length = b => (b.channels[0] ? b.channels[0].length : 0);
  const duration = b => length(b) / b.sr;
  /** Throw unless `b` is a buffer (the one shape every function here takes). */
  function need(b, who) {
    if (!b || !num(b.sr) || b.sr <= 0 || !Array.isArray(b.channels) || !b.channels.length || b.channels.some(c => Object.prototype.toString.call(c) !== '[object Float32Array]' || c.length !== b.channels[0].length))
      throw new Error(`Reel.synth.${who}: expected a buffer { sr, channels: [Float32Array, …] } with channels of one length — got ${b && typeof b === 'object' ? `{ ${Object.keys(b).join(', ')} }` : typeof b}`);
    return b;
  }
  const copy = b => ({ sr: b.sr, channels: b.channels.map(c => c.slice()) });
  const samples = (o, dflt) => Math.max(1, Math.round((num(o.dur) && o.dur > 0 ? o.dur : dflt) * (o.sr || SR)));

  // ── envelopes ─────────────────────────────────────────────────────────────
  /**
   * An envelope as a function of seconds: { attack, decay, sustain, release } (an ADSR over `dur`; the defaults click-proof:
   * 5 ms in, 20 ms out) or points [[t, level], …] (linear between them, held outside), or null (always 1).
   */
  function envelope(env, dur) {
    if (env === false) return () => 1;
    if (Array.isArray(env)) {
      const pts = env.map(p => [+p[0], +p[1]]);
      return t => {
        if (t <= pts[0][0]) return pts[0][1];
        for (let k = 1; k < pts.length; k++)
          if (t <= pts[k][0]) {
            const [t0, v0] = pts[k - 1],
              [t1, v1] = pts[k];
            return t1 > t0 ? v0 + ((v1 - v0) * (t - t0)) / (t1 - t0) : v1;
          }
        return pts[pts.length - 1][1];
      };
    }
    const e = env || {},
      a = num(e.attack) ? Math.max(0, e.attack) : 0.005,
      r = num(e.release) ? Math.max(0, e.release) : 0.02,
      d = num(e.decay) ? Math.max(0, e.decay) : 0,
      s = num(e.sustain) ? e.sustain : 1;
    return t => {
      let v = 1;
      if (t < a) v = t / a;
      else if (d > 0 && t < a + d) v = 1 - ((1 - s) * (t - a)) / d;
      else v = d > 0 ? s : 1;
      if (r > 0 && t > dur - r) v *= Math.max(0, (dur - t) / r);
      return v;
    };
  }
  /** Apply a gain function of time, sample by sample, to every channel (in place: only on buffers made here). */
  function shape(b, f) {
    const n = length(b);
    for (let i = 0; i < n; i++) {
      const g = f(i / b.sr);
      for (const c of b.channels) c[i] *= g;
    }
    return b;
  }
  /** Copy channel 0 into the other channels (a mono source made wide later by pan, not by phase tricks). */
  function spread(b, channels) {
    for (let c = 1; c < channels; c++) b.channels.push(b.channels[0].slice());
    return b;
  }

  // ── generators ────────────────────────────────────────────────────────────
  // sin(2π u) for u in [0, 1) from a 4096-point table, linearly interpolated (error under 3e-7): the Shepard tone's ten
  // gliding voices call it for every sample, and Math.sin was most of its cost
  const TABLE = new Float64Array(4097);
  for (let k = 0; k <= 4096; k++) TABLE[k] = Math.sin((TAU * k) / 4096);
  const sine = u => {
    const p = u * 4096,
      k = p | 0;
    return TABLE[k] + (TABLE[k + 1] - TABLE[k]) * (p - k);
  };
  /** Sine partials over a fundamental f, under an envelope. */
  function additive(o = {}) {
    const sr = o.sr || SR,
      n = samples(o, 1),
      dur = n / sr,
      f = num(o.f) ? o.f : 220,
      list = (Array.isArray(o.partials) ? o.partials : [1, 0.5, 0.33, 0.25]).map((p, k) => (num(p) ? { ratio: k + 1, amp: p } : p)),
      r = R.rng(R.seedOf('synth:additive', o.seed == null ? 1 : o.seed)),
      parts = list.map(p => ({ w: (TAU * f * (num(p.ratio) ? p.ratio : 1)) / sr, amp: num(p.amp) ? p.amp : 1, phase: num(p.phase) ? p.phase : r() * TAU, decay: num(p.decay) && p.decay > 0 ? p.decay : 0 })).filter(p => p.w < Math.PI), // over Nyquist: left out, not aliased
      norm = parts.reduce((s, p) => s + Math.abs(p.amp), 0) || 1,
      g = (num(o.gain) ? o.gain : 0.5) / norm,
      ev = envelope(o.env, dur),
      b = buffer(n, 1, sr),
      x = b.channels[0];
    for (const p of parts) {
      const k = p.decay ? Math.exp(-1 / (p.decay * sr)) : 1;
      let a = p.amp;
      for (let i = 0; i < n; i++) {
        x[i] += a * Math.sin(p.phase + p.w * i);
        a *= k;
      }
    }
    for (let i = 0; i < n; i++) x[i] *= g * ev(i / sr);
    return spread(b, o.channels || 1);
  }

  /** One channel of seeded noise of a colour. */
  function noiseData(n, color, r) {
    const x = new Float32Array(n);
    let b0 = 0,
      b1 = 0,
      b2 = 0,
      br = 0;
    for (let i = 0; i < n; i++) {
      const w = r() * 2 - 1;
      if (color === 'pink') {
        b0 = 0.99765 * b0 + w * 0.099046;
        b1 = 0.963 * b1 + w * 0.2965164;
        b2 = 0.57 * b2 + w * 1.0526913; // Paul Kellet's economy pink filter (audio.js's noise beds use the same)
        x[i] = (b0 + b1 + b2 + w * 0.1848) * 0.22;
      } else if (color === 'brown') {
        br = (br + 0.02 * w) / 1.02;
        x[i] = br * 3.2;
      } else x[i] = w;
    }
    return x;
  }
  /** Seeded noise; every channel has its own seed (decorrelated: a wide noise bed). */
  function noise(o = {}) {
    const sr = o.sr || SR,
      n = samples(o, 1),
      color = o.color || 'white',
      seed = o.seed == null ? 1 : o.seed,
      chs = o.channels || 1,
      b = { sr, channels: [] };
    for (let c = 0; c < chs; c++) b.channels.push(noiseData(n, color, R.rng(R.seedOf('synth:noise', color, seed, c))));
    let out = o.filter ? filter(b, o.filter) : b;
    const g = num(o.gain) ? o.gain : 0.5,
      ev = envelope(o.env, n / sr);
    return shape(out, t => g * ev(t));
  }

  /** A sine sub with its octave, optionally pulsing. */
  function sub(o = {}) {
    const sr = o.sr || SR,
      n = samples(o, 2),
      dur = n / sr,
      f = num(o.f) ? o.f : 45,
      h = num(o.harmonics) ? o.harmonics : 0.25,
      p = num(o.pulse) ? { rate: o.pulse } : o.pulse || null,
      rate = p && num(p.rate) && p.rate > 0 ? p.rate : 0,
      depth = p && num(p.depth) ? p.depth : 0.75,
      decay = p && num(p.decay) ? p.decay : rate ? 0.35 / rate : 0,
      g = (num(o.gain) ? o.gain : 0.6) / (1 + h),
      ev = envelope(o.env, dur),
      b = buffer(n, 1, sr),
      x = b.channels[0],
      w = (TAU * f) / sr;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      let a = 1;
      if (rate) {
        const since = (t * rate - Math.floor(t * rate)) / rate; // seconds since the last pulse
        a = 1 - depth + depth * Math.exp(-since / decay);
      }
      x[i] = g * a * ev(t) * (Math.sin(w * i) + h * Math.sin(2 * w * i));
    }
    return spread(b, o.channels || 1);
  }

  /** PolyBLEP: the correction that takes the alias out of a naive saw's jump. */
  function blep(t, dt) {
    if (t < dt) {
      t /= dt;
      return t + t - t * t - 1;
    }
    if (t > 1 - dt) {
      t = (t - 1) / dt;
      return t * t + t + t + 1;
    }
    return 0;
  }
  /** A saw chord through an opening low-pass, growing to its peak, then a short release. */
  function swell(o = {}) {
    const sr = o.sr || SR,
      n = samples(o, 1.5),
      dur = n / sr,
      f = num(o.f) ? o.f : 110,
      notes = Array.isArray(o.notes) && o.notes.length ? o.notes : [1, 1.4983, 2.0036],
      from = num(o.from) ? o.from : 260,
      to = num(o.to) ? o.to : 3400,
      curve = num(o.curve) ? o.curve : 2,
      rel = num(o.release) ? o.release : 0.08,
      g = (num(o.gain) ? o.gain : 0.5) / Math.sqrt(notes.length),
      r = R.rng(R.seedOf('synth:swell', o.seed == null ? 1 : o.seed)),
      ph = notes.map(() => r()),
      raw = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      let s = 0;
      for (let k = 0; k < notes.length; k++) {
        const dt = (f * notes[k]) / sr;
        let t = ph[k];
        s += 2 * t - 1 - blep(t, dt);
        t += dt;
        ph[k] = t - Math.floor(t);
      }
      raw[i] = s;
    }
    const b = filter({ sr, channels: [raw] }, { type: 'lowpass', f: [[0, from], [dur, to]], q: 1.2 });
    shape(b, t => {
      const u = Math.min(1, t / Math.max(1e-6, dur - rel));
      return g * Math.pow(u, curve) * (t > dur - rel ? Math.max(0, (dur - t) / rel) : 1);
    });
    return spread(b, o.channels || 1);
  }

  /**
   * The Shepard tone. Voice j sits at log-position u = (j + octaves · t / dur) mod partials (up; down runs it backwards)
   * and sounds base · 2^u under the window ½ − ½ cos(2π u / partials): silent where it wraps from the top to the bottom.
   * After dur every voice stands where the voice `octaves` above it stood at 0, at its pitch and level. With loop: true
   * its phase is brought there too: each voice gets a constant offset of under ½ cycle over the whole buffer (a frequency
   * error below 1 / (2 · dur) Hz) so that its phase at dur is the starting phase of the voice whose place it takes — the
   * sample after the last one equals the first. `base` is not rounded: any base closes.
   */
  function shepard(o = {}) {
    const sr = o.sr || SR,
      n = samples(o, 8),
      dur = n / sr,
      P = Math.max(2, Math.round(num(o.partials) ? o.partials : 10)),
      base = num(o.base) ? o.base : 20,
      dir = o.direction === 'down' ? -1 : 1,
      loop = o.loop !== false,
      oct = loop ? Math.max(1, Math.round(num(o.octaves) ? o.octaves : 1)) : num(o.octaves) ? o.octaves : 1,
      extra = Math.max(0, Math.round(o.tail || 0)), // samples past the loop (tests: sample n must equal sample 0)
      r = R.rng(R.seedOf('synth:shepard', o.seed == null ? 1 : o.seed)),
      phi0 = Array.from({ length: P }, () => r()), // starting phases, in cycles
      g = ((num(o.gain) ? o.gain : 0.5) * 0.45) / Math.sqrt((3 * P) / 8), // ≈ the peak: P random-phase partials under the window
      b = buffer(n + extra, 1, sr),
      x = b.channels[0],
      step = (dir * oct) / n, // log-position per sample
      fq = new Float64Array(n + extra + 1); // one voice's frequency at every sample, cycles per sample
    // A voice's frequency track: base · 2^u with u wrapped into [0, P), shared by the closure sum and the synthesis. Each
    // sample is the last one × 2^step (Math.pow on every sample was most of the cost), computed afresh at a wrap and
    // every 1024 samples, so it never drifts.
    const q = Math.pow(2, step),
      track = j => {
        let u = 0;
        for (let i = 0; i <= n + extra; i++) {
          if ((i & 1023) === 0) {
            u = (j + step * i) % P;
            if (u < 0) u += P;
            fq[i] = (base * Math.pow(2, u)) / sr;
            continue;
          }
          u += step;
          if (u >= P || u < 0) {
            u += u < 0 ? P : -P;
            fq[i] = (base * Math.pow(2, u)) / sr;
          } else fq[i] = fq[i - 1] * q;
        }
      };
    for (let j = 0; j < P; j++) {
      track(j);
      // the phase each step adds, at the middle of the step (trapezoid): summed in doubles
      let off = 0;
      if (loop) {
        let total = 0;
        for (let i = 0; i < n; i++) total += 0.5 * (fq[i] + fq[i + 1]);
        const k = (((j + dir * oct) % P) + P) % P; // the voice whose place j takes at dur
        let d = phi0[k] - (phi0[j] + total);
        d -= Math.round(d); // the nearest closure: |d| ≤ ½ cycle
        off = d / n; // the offset each step adds
      }
      // the window ½ − ½ cos(2π u / P) is periodic in u, so the wrap does not touch it: a rotation, renewed every 4096
      // samples from the exact angle so that it cannot drift
      const wa = (TAU * step) / P,
        cw = Math.cos(wa),
        sw = Math.sin(wa);
      let ph = phi0[j],
        c = 1,
        s = 0;
      for (let i = 0; i < n + extra; i++) {
        if ((i & 4095) === 0) {
          c = Math.cos((TAU * (j + step * i)) / P);
          s = Math.sin((TAU * (j + step * i)) / P);
        }
        x[i] += (0.5 - 0.5 * c) * sine(ph - Math.floor(ph));
        ph += 0.5 * (fq[i] + fq[i + 1]) + off;
        const c2 = c * cw - s * sw;
        s = s * cw + c * sw;
        c = c2;
      }
    }
    for (let i = 0; i < n + extra; i++) x[i] *= g;
    return spread(b, o.channels || 1);
  }

  // ── operations ────────────────────────────────────────────────────────────
  /** The rising zero crossing of channel 0 nearest to sample i, within ±w samples (i itself when there is none). */
  function zeroNear(x, i, w) {
    for (let d = 0; d <= w; d++)
      for (const j of d ? [i - d, i + d] : [i]) if (j > 0 && j < x.length && x[j - 1] < 0 && x[j] >= 0) return j;
    return i;
  }
  /** Seconds t0…t1 of a buffer, optionally from zero crossing to zero crossing. */
  function cut(b, t0, t1, o = {}) {
    need(b, 'cut');
    if (!num(t0) || !num(t1) || t1 <= t0) throw new Error(`Reel.synth.cut: t0 and t1 are seconds with t1 > t0 — got ${quote(t0)}, ${quote(t1)}`);
    const n = length(b);
    let i0 = Math.max(0, Math.min(n, Math.round(t0 * b.sr))),
      i1 = Math.max(0, Math.min(n, Math.round(t1 * b.sr)));
    if (o.zeroCross) {
      const w = Math.round((num(o.search) ? o.search : 0.01) * b.sr),
        x = b.channels[0];
      i0 = zeroNear(x, i0, w);
      i1 = zeroNear(x, i1, w);
    }
    if (i1 <= i0) throw new Error(`Reel.synth.cut: ${t0}…${t1} s is empty in a buffer of ${duration(b).toFixed(3)} s`);
    const out = { sr: b.sr, channels: b.channels.map(c => c.slice(i0, i1)) };
    out.from = i0 / b.sr; // where the cut really starts and ends (after the zero-crossing search)
    out.to = i1 / b.sr;
    return o.fade ? fade(out, { in: o.fade, out: o.fade }) : out;
  }
  /** n identical copies end to end: every repeat is the same bytes. */
  function loop(b, n) {
    need(b, 'loop');
    n = Math.max(1, Math.floor(n) || 1);
    const len = length(b);
    return {
      sr: b.sr,
      channels: b.channels.map(c => {
        const x = new Float32Array(len * n);
        for (let k = 0; k < n; k++) x.set(c, k * len);
        return x;
      }),
    };
  }
  /** The sum of buffers (or { buffer, at, gain }), as long as the longest; mono items join every channel. */
  function mix(...items) {
    if (items.length === 1 && Array.isArray(items[0])) items = items[0];
    const list = items.map(it => (it && it.channels ? { buffer: it, at: 0, gain: 1 } : Object.assign({ at: 0, gain: 1 }, it)));
    if (!list.length) throw new Error('Reel.synth.mix: nothing to mix');
    list.forEach(it => need(it.buffer, 'mix'));
    const sr = list[0].buffer.sr;
    if (list.some(it => it.buffer.sr !== sr)) throw new Error(`Reel.synth.mix: every buffer needs the same sample rate — got ${list.map(it => it.buffer.sr).join(', ')}`);
    const chs = Math.max(...list.map(it => it.buffer.channels.length)),
      len = Math.max(...list.map(it => Math.round(it.at * sr) + length(it.buffer))),
      out = buffer(len, chs, sr);
    for (const it of list) {
      const off = Math.round(it.at * sr);
      for (let c = 0; c < chs; c++) {
        const src = it.buffer.channels[Math.min(c, it.buffer.channels.length - 1)],
          dst = out.channels[c];
        for (let i = 0; i < src.length; i++) dst[off + i] += src[i] * it.gain;
      }
    }
    return out;
  }
  /** ×k, or { db }. */
  function gain(b, k) {
    need(b, 'gain');
    const g = num(k) ? k : k && num(k.db) ? dB(k.db) : NaN;
    if (!num(g)) throw new Error(`Reel.synth.gain: a factor (0.5) or { db: -6 } — got ${quote(k)}`);
    const out = copy(b);
    for (const c of out.channels) for (let i = 0; i < c.length; i++) c[i] *= g;
    return out;
  }
  /** Fade in over o.in s and out over o.out s. */
  function fade(b, o = {}) {
    need(b, 'fade');
    const n = length(b),
      fi = Math.min(n, Math.round((num(o.in) ? o.in : 0) * b.sr)),
      fo = Math.min(n, Math.round((num(o.out) ? o.out : 0) * b.sr)),
      sh = o.shape === 'sine' ? u => Math.sin((u * Math.PI) / 2) : o.shape === 'exp' ? u => u * u : u => u,
      out = copy(b);
    for (const c of out.channels) {
      for (let i = 0; i < fi; i++) c[i] *= sh(i / fi);
      for (let i = 0; i < fo; i++) c[n - 1 - i] *= sh(i / fo);
    }
    return out;
  }
  const TYPES_F = ['lowpass', 'highpass', 'bandpass', 'notch', 'peaking', 'lowshelf', 'highshelf', 'allpass'];
  /** RBJ cookbook coefficients → [b0, b1, b2, a1, a2] normalised by a0. */
  function coeffs(type, f, q, gainDb, sr) {
    const w = (TAU * Math.min(f, sr * 0.49)) / sr,
      cs = Math.cos(w),
      al = Math.sin(w) / (2 * q),
      A = Math.pow(10, gainDb / 40);
    let b0, b1, b2, a0, a1, a2;
    if (type === 'lowpass') [b0, b1, b2, a0, a1, a2] = [(1 - cs) / 2, 1 - cs, (1 - cs) / 2, 1 + al, -2 * cs, 1 - al];
    else if (type === 'highpass') [b0, b1, b2, a0, a1, a2] = [(1 + cs) / 2, -(1 + cs), (1 + cs) / 2, 1 + al, -2 * cs, 1 - al];
    else if (type === 'bandpass') [b0, b1, b2, a0, a1, a2] = [al, 0, -al, 1 + al, -2 * cs, 1 - al];
    else if (type === 'notch') [b0, b1, b2, a0, a1, a2] = [1, -2 * cs, 1, 1 + al, -2 * cs, 1 - al];
    else if (type === 'allpass') [b0, b1, b2, a0, a1, a2] = [1 - al, -2 * cs, 1 + al, 1 + al, -2 * cs, 1 - al];
    else if (type === 'peaking') [b0, b1, b2, a0, a1, a2] = [1 + al * A, -2 * cs, 1 - al * A, 1 + al / A, -2 * cs, 1 - al / A];
    else {
      const s = 2 * Math.sqrt(A) * al,
        lo = type === 'lowshelf' ? 1 : -1;
      b0 = A * (A + 1 - lo * (A - 1) * cs + s);
      b1 = lo * 2 * A * (A - 1 - lo * (A + 1) * cs);
      b2 = A * (A + 1 - lo * (A - 1) * cs - s);
      a0 = A + 1 + lo * (A - 1) * cs + s;
      a1 = -lo * 2 * (A - 1 + lo * (A + 1) * cs);
      a2 = A + 1 + lo * (A - 1) * cs - s;
    }
    return [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0];
  }
  /** A biquad; f a number, or a sweep [[t, Hz], …] (log-interpolated, coefficients renewed every 32 samples). */
  function filter(b, o = {}) {
    need(b, 'filter');
    const type = o.type || 'lowpass';
    if (!TYPES_F.includes(type)) throw new Error(`Reel.synth.filter: type ${quote(type)} — use one of ${TYPES_F.join(' ')}`);
    const q = num(o.q) && o.q > 0 ? o.q : 0.7071,
      gdb = num(o.gain) ? o.gain : 0,
      sweep = Array.isArray(o.f) ? o.f.map(p => [+p[0], Math.log(Math.max(1, +p[1]))]) : null,
      fixed = num(o.f) ? o.f : 1000,
      fAt = t => {
        if (!sweep) return fixed;
        if (t <= sweep[0][0]) return Math.exp(sweep[0][1]);
        for (let k = 1; k < sweep.length; k++)
          if (t <= sweep[k][0]) {
            const [t0, v0] = sweep[k - 1],
              [t1, v1] = sweep[k];
            return Math.exp(t1 > t0 ? v0 + ((v1 - v0) * (t - t0)) / (t1 - t0) : v1);
          }
        return Math.exp(sweep[sweep.length - 1][1]);
      },
      n = length(b),
      out = { sr: b.sr, channels: [] };
    for (const x of b.channels) {
      const y = new Float32Array(n);
      let x1 = 0,
        x2 = 0,
        y1 = 0,
        y2 = 0,
        c = coeffs(type, fAt(0), q, gdb, b.sr);
      for (let i = 0; i < n; i++) {
        if (sweep && (i & 31) === 0) c = coeffs(type, fAt(i / b.sr), q, gdb, b.sr);
        const v = c[0] * x[i] + c[1] * x1 + c[2] * x2 - c[3] * y1 - c[4] * y2;
        x2 = x1;
        x1 = x[i];
        y2 = y1;
        y1 = v;
        y[i] = v;
      }
      out.channels.push(y);
    }
    return out;
  }
  /** To a peak in dBFS (default −1), or an RMS level ({ rms: −18 }). Silence stays silence. */
  function normalize(b, o = {}) {
    need(b, 'normalize');
    let pk = 0,
      ss = 0,
      cnt = 0;
    for (const c of b.channels)
      for (let i = 0; i < c.length; i++) {
        const a = Math.abs(c[i]);
        if (a > pk) pk = a;
        ss += c[i] * c[i];
        cnt++;
      }
    if (!pk) return copy(b);
    const k = num(o.rms) ? dB(o.rms) / Math.sqrt(ss / cnt) : dB(num(o.peak) ? o.peak : -1) / pk;
    return gain(b, k);
  }
  /** A buffer that loops without a click: its last `xfade` seconds, crossfaded at equal power into its head, then dropped. */
  function seamless(b, xfade = 0.05) {
    need(b, 'seamless');
    const n = length(b),
      m = Math.min(Math.floor(n / 2), Math.max(1, Math.round(xfade * b.sr))),
      out = { sr: b.sr, channels: b.channels.map(c => c.slice(0, n - m)) };
    for (let c = 0; c < b.channels.length; c++) {
      const src = b.channels[c],
        dst = out.channels[c];
      for (let i = 0; i < m; i++) {
        const u = (i + 0.5) / m;
        dst[i] = src[i] * Math.sin((u * Math.PI) / 2) + src[n - m + i] * Math.cos((u * Math.PI) / 2);
      }
    }
    return out;
  }
  /** How far a loop is from closed: max over channels of |sample 0 − next[c]| (next: the sample that would follow the last). */
  function closure(b, next) {
    need(b, 'closure');
    let m = 0;
    b.channels.forEach((c, k) => {
      const v = Array.isArray(next) || ArrayBuffer.isView(next) ? next[k] : next;
      m = Math.max(m, Math.abs(c[0] - v));
    });
    return m;
  }

  // ── the world's own sounds (stage 10): a room, a footstep, cloth, a place's tone ─────────────────────────────
  /**
   * room(buffer, { rt60, predelay, damp, wet, dry, size, slap, seed }) — a short room: eight damped feedback combs and four
   * allpasses per channel (the Schroeder / Moorer reverb as Freeverb tunes it), each comb's feedback set so the tail falls
   * 60 dB in `rt60` seconds (0.05…4), `damp` (0…1) the high frequencies the walls swallow (0 tiles … 1 curtains), `size`
   * the delays' scale (0.5…1.5), `predelay` (s) before the tail, `slap` { t, gain }: one early echo (a facade across the
   * street). The right channel's delays are spread by 23 samples (Freeverb's stereo). Returns a stereo buffer, the input's
   * length plus the tail: dry × input + wet × the tail, the tail scaled so an impulse's tail carries `wet` of its energy
   * (wet 0.2: the room is felt, not heard). Pure: the same input gives the same samples.
   */
  const COMBS = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617],
    ALLPASS = [556, 441, 341, 225];
  function room(b, o = {}) {
    need(b, 'room');
    const sr = b.sr,
      rt = Math.min(4, Math.max(0.05, num(o.rt60) ? o.rt60 : 0.5)),
      damp = Math.min(0.95, Math.max(0, num(o.damp) ? o.damp : 0.4)),
      size = Math.min(1.5, Math.max(0.5, num(o.size) ? o.size : Math.min(1.5, Math.max(0.5, 0.55 + rt * 0.45)))),
      wet = Math.max(0, num(o.wet) ? o.wet : 0.2),
      dry = num(o.dry) ? o.dry : 1,
      pre = Math.round(Math.max(0, num(o.predelay) ? o.predelay : 0.008) * sr),
      tail = Math.round(Math.min(rt * 1.1, 4) * sr),
      n = length(b),
      N = n + pre + tail,
      scale = sr / 44100,
      input = new Float64Array(n);
    for (const c of b.channels) for (let i = 0; i < n; i++) input[i] += c[i] / b.channels.length;
    const wetCh = [];
    for (let ch = 0; ch < 2; ch++) {
      const y = new Float64Array(N);
      for (const base of COMBS) {
        const d = Math.max(1, Math.round((base + ch * 23) * scale * size)),
          g = Math.pow(10, (-3 * d) / (rt * sr)),
          buf = new Float64Array(d);
        let k = 0,
          lp = 0;
        for (let i = 0; i < N; i++) {
          const out = buf[k];
          lp = out * (1 - damp) + lp * damp;
          const x = i >= pre && i - pre < n ? input[i - pre] : 0;
          buf[k] = x + lp * g;
          y[i] += out;
          if (++k === d) k = 0;
        }
      }
      for (const base of ALLPASS) {
        const d = Math.max(1, Math.round((base + ch * 23) * scale)),
          buf = new Float64Array(d);
        let k = 0;
        for (let i = 0; i < N; i++) {
          const bo = buf[k],
            x = y[i];
          buf[k] = x + bo * 0.5;
          y[i] = bo - x;
          if (++k === d) k = 0;
        }
      }
      wetCh.push(y);
    }
    // the tail's level: what a unit impulse would put into it, measured once per (rt, damp, size, sr)
    const unit = roomUnit(rt, damp, size, sr),
      k = wet / unit,
      out = buffer(N, 2, sr),
      slapAt = o.slap && num(o.slap.t) ? Math.round(o.slap.t * sr) : 0,
      slapG = o.slap && num(o.slap.gain) ? o.slap.gain : 0;
    for (let ch = 0; ch < 2; ch++) {
      const x = out.channels[ch],
        src = b.channels[Math.min(ch, b.channels.length - 1)],
        w = wetCh[ch];
      for (let i = 0; i < N; i++) {
        let v = w[i] * k;
        if (i < n) v += dry * src[i];
        if (slapG && i >= slapAt && i - slapAt < n) v += slapG * src[i - slapAt] * (ch ? 0.8 : 1);
        x[i] = v;
      }
    }
    return out;
  }
  const UNITS = new Map();
  /** The RMS-over-the-tail of room()'s raw wet signal for a unit impulse: what `wet` is measured against. */
  function roomUnit(rt, damp, size, sr) {
    const key = [rt, damp, size, sr].join(':');
    if (UNITS.has(key)) return UNITS.get(key);
    UNITS.set(key, 1);
    const imp = buffer(1, 1, sr);
    imp.channels[0][0] = 1;
    const r = room(imp, { rt60: rt, damp, size, wet: 1, dry: 0, predelay: 0 });
    let e = 0;
    for (const c of r.channels) for (let i = 0; i < c.length; i++) e += c[i] * c[i];
    const u = Math.sqrt(e / 2) || 1;
    UNITS.set(key, u);
    return u;
  }

  /** A decaying sine burst into x at sample i0: f Hz, `tau` s decay, amplitude a (a heel's thump, a body's knock). */
  function thump(x, sr, i0, f, tau, a, glide = 0) {
    const m = Math.min(x.length - i0, Math.round(tau * 6 * sr));
    for (let i = 0; i < m; i++) {
      const t = i / sr,
        ff = f * (1 + glide * Math.exp(-t / 0.01));
      x[i0 + i] += a * Math.exp(-t / tau) * Math.sin(TAU * ff * t) * Math.min(1, i / (0.0015 * sr));
    }
  }
  /** Filtered noise grains into x: each grain [t (s), len (s), amp] through a biquad of `f` Hz / q. */
  function grains(x, sr, list, f, q, type, r) {
    const c = coeffs(type || 'bandpass', f, q || 1, 0, sr);
    for (const [t, len, a] of list) {
      const i0 = Math.round(t * sr),
        m = Math.min(x.length - i0, Math.round(len * sr));
      let x1 = 0,
        x2 = 0,
        y1 = 0,
        y2 = 0;
      for (let i = 0; i < m; i++) {
        const w = r() * 2 - 1,
          v = c[0] * w + c[1] * x1 + c[2] * x2 - c[3] * y1 - c[4] * y2;
        x2 = x1;
        x1 = w;
        y2 = y1;
        y1 = v;
        const u = i / m,
          env = Math.min(1, u * 12) * Math.pow(1 - u, 2);
        x[i0 + i] += a * v * env;
      }
    }
  }
  /**
   * step({ surface, weight, scuff, dur, seed, gain }) — one footstep: a heel strike (a low thump and the surface's own
   * crack) and, 50–90 ms later, the toe. `surface`: hard (concrete, a studio floor) · wood (a floor that rings a little) ·
   * tile (bright) · snow (a crunch of tiny grains) · gravel (many clicks) · sand (a soft hiss) · wet (a splash on top of the
   * hard step) · grass. `weight` 0…1 (a child 0.3, a horse 1), `scuff` 0…1 (a shuffle: the sole drags after the step).
   */
  const SURFACES = {
    hard: { f: 2600, q: 1.1, len: 0.03, thump: 95, tau: 0.018, grains: 1, hiss: 0 },
    wood: { f: 900, q: 2.2, len: 0.05, thump: 120, tau: 0.03, grains: 1, hiss: 0 },
    tile: { f: 3400, q: 1.6, len: 0.025, thump: 110, tau: 0.015, grains: 1, hiss: 0 },
    snow: { f: 1800, q: 0.8, len: 0.006, thump: 70, tau: 0.02, grains: 26, spread: 0.13, hiss: 0 },
    gravel: { f: 3000, q: 1.4, len: 0.004, thump: 80, tau: 0.015, grains: 18, spread: 0.07, hiss: 0 },
    sand: { f: 2200, q: 0.6, len: 0.09, thump: 60, tau: 0.02, grains: 1, hiss: 0.5 },
    wet: { f: 2600, q: 1.1, len: 0.03, thump: 95, tau: 0.018, grains: 1, hiss: 0, splash: 1 },
    grass: { f: 2400, q: 0.7, len: 0.07, thump: 65, tau: 0.02, grains: 6, spread: 0.06, hiss: 0.3 },
  };
  function step(o = {}) {
    const sr = o.sr || SR,
      n = samples(o, 0.35),
      S = SURFACES[o.surface || 'hard'] || SURFACES.hard,
      wgt = num(o.weight) ? Math.min(1, Math.max(0, o.weight)) : 0.6,
      scuff = num(o.scuff) ? Math.min(1, Math.max(0, o.scuff)) : 0,
      r = R.rng(R.seedOf('synth:step', o.surface || 'hard', o.seed == null ? 1 : o.seed)),
      b = buffer(n, 1, sr),
      x = b.channels[0],
      toe = 0.05 + 0.04 * r();
    for (const [at, a] of [[0.002, 1], [toe, 0.55 + 0.2 * r()]]) {
      thump(x, sr, Math.round(at * sr), S.thump * (0.8 + 0.4 * wgt) * (0.9 + 0.2 * r()), S.tau * (0.7 + 0.6 * wgt), a * (0.35 + 0.65 * wgt), 0.3);
      const list = [];
      for (let k = 0; k < S.grains; k++) list.push([at + (S.grains > 1 ? r() * S.spread : 0), S.len * (0.6 + 0.8 * r()), a * (S.grains > 1 ? 0.5 + 0.5 * r() : 1) * 0.9]);
      grains(x, sr, list, S.f * (0.85 + 0.3 * r()), S.q, 'bandpass', r);
      if (S.hiss) grains(x, sr, [[at, 0.12, a * S.hiss * 0.6]], 3200, 0.5, 'highpass', r);
      if (S.splash) grains(x, sr, [[at + 0.004, 0.11, a * 0.7], [at + 0.03, 0.08, a * 0.35]], 4200, 0.6, 'highpass', r);
    }
    if (scuff) grains(x, sr, [[toe + 0.02, 0.14 + 0.1 * scuff, scuff * 0.35]], S.f * 0.7, 0.7, 'bandpass', r);
    let peak = 0;
    for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(x[i]));
    const g = (num(o.gain) ? o.gain : 0.5) / (peak || 1),
      ev = envelope({ attack: 0.0005, release: 0.03 }, n / sr);
    shape(b, t => g * ev(t));
    return spread(b, o.channels || 1);
  }
  /**
   * rustle({ fabric, dur, amount, seed, gain }) — cloth moving: noise in the fabric's band, broken into grains (fibres
   * catching on each other) under a swell over `dur`. `fabric`: cotton · denim · wool · silk · coat (a heavy outer layer)
   * · knit. `amount` 0…1: how much the cloth moves (the grains' density and level).
   */
  const FABRICS = { cotton: [2400, 0.9], denim: [1500, 1.1], wool: [900, 0.8], silk: [4800, 1.2], coat: [1100, 0.9], knit: [1300, 0.7] };
  function rustle(o = {}) {
    const sr = o.sr || SR,
      n = samples(o, 0.6),
      dur = n / sr,
      F = FABRICS[o.fabric || 'cotton'] || FABRICS.cotton,
      amt = num(o.amount) ? Math.min(1, Math.max(0, o.amount)) : 0.5,
      r = R.rng(R.seedOf('synth:rustle', o.fabric || 'cotton', o.seed == null ? 1 : o.seed)),
      b = buffer(n, 1, sr),
      x = b.channels[0],
      count = Math.round(dur * (20 + 60 * amt)),
      list = [];
    for (let k = 0; k < count; k++) {
      const t = r() * dur * 0.92,
        sw = Math.sin(Math.PI * (t / dur)); // the move swells and falls
      list.push([t, 0.008 + 0.03 * r(), sw * (0.25 + 0.75 * r())]);
    }
    grains(x, sr, list, F[0], F[1], 'bandpass', r);
    // the soft bed under the grains: the whole surface brushing
    grains(x, sr, [[0, dur * 0.98, 0.18 + 0.2 * amt]], F[0] * 0.7, 0.5, 'bandpass', r);
    let peak = 0;
    for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(x[i]));
    const g = ((num(o.gain) ? o.gain : 0.5) * (0.5 + 0.5 * amt)) / (peak || 1),
      ev = envelope({ attack: 0.02, release: 0.06 }, dur);
    shape(b, t => g * ev(t));
    return spread(b, o.channels || 1);
  }
  /**
   * roomtone({ place, dur, seed, gain, channels }) — the sound of a place with nobody making one: what a set sounds like
   * between the words. `place`: room (a quiet flat: low air, a far fridge hum) · lab (ventilation: a band of air, a 100 Hz
   * hum and a fan's whine) · street (traffic: a low rumble whose cars pass on seeded swells, the city's hiss) · studio
   * (almost nothing: a low air) · wind (open land: gusts through a moving band) · water (a slow swell of waves) · rain (a
   * dense patter) · void (a deep, faint drone). Stereo by default (each channel its own noise: wide, not phasey).
   */
  const PLACES = ['room', 'lab', 'street', 'studio', 'wind', 'water', 'rain', 'void'];
  function roomtone(o = {}) {
    const sr = o.sr || SR,
      n = samples(o, 4),
      dur = n / sr,
      place = o.place || 'room',
      seed = o.seed == null ? 1 : o.seed,
      chs = o.channels || 2,
      out = buffer(n, chs, sr),
      vn = (t, s) => (R.noise ? R.noise.n1(t, seed * 131 + s) : 0.5); // a slow value noise 0…1
    for (let c = 0; c < chs; c++) {
      const r = R.rng(R.seedOf('synth:roomtone', place, seed, c)),
        x = out.channels[c],
        layer = (color, ftype, f, q, a, mod) => {
          const raw = { sr, channels: [noiseData(n, color, r)] },
            y = filter(raw, { type: ftype, f, q }).channels[0];
          for (let i = 0; i < n; i++) x[i] += a * y[i] * (mod ? mod(i / sr) : 1);
        },
        hum = (f, a) => {
          for (let i = 0; i < n; i++) x[i] += a * Math.sin(TAU * f * (i / sr) + c * 0.7);
        };
      if (place === 'room') {
        layer('pink', 'lowpass', 500, 0.7, 0.5);
        layer('brown', 'lowpass', 180, 0.7, 0.6);
        hum(120, 0.008);
      } else if (place === 'lab') {
        layer('pink', 'bandpass', 260, 0.6, 0.9);
        layer('white', 'highpass', 3500, 0.7, 0.03);
        hum(100, 0.025);
        hum(200, 0.012);
        hum(1730, 0.003);
      } else if (place === 'street') {
        const cars = t => 0.45 + 1.1 * Math.pow(vn(t * 0.18, 7 + c), 2.2);
        layer('brown', 'lowpass', 260, 0.7, 1.1, cars);
        layer('pink', 'bandpass', 900, 0.5, 0.25, cars);
        layer('white', 'highpass', 2500, 0.7, 0.04);
      } else if (place === 'studio') {
        layer('pink', 'lowpass', 220, 0.7, 0.35);
      } else if (place === 'wind') {
        const gust = t => 0.3 + 1.2 * Math.pow(vn(t * 0.22, 11), 1.6);
        layer('pink', 'bandpass', 520, 0.7, 1.0, gust);
        layer('brown', 'lowpass', 150, 0.7, 0.6, gust);
      } else if (place === 'water') {
        const swell = t => 0.35 + 0.9 * Math.pow(0.5 + 0.5 * Math.sin(TAU * t / (6.5 + c * 0.4) + vn(t * 0.1, 13) * 3), 2);
        layer('pink', 'lowpass', 1400, 0.6, 1.0, swell);
        layer('brown', 'lowpass', 200, 0.7, 0.5);
      } else if (place === 'rain') {
        layer('white', 'bandpass', 4200, 0.4, 0.5);
        layer('pink', 'lowpass', 900, 0.7, 0.4);
      } else {
        layer('brown', 'lowpass', 110, 0.7, 0.9);
        hum(55, 0.01);
      }
    }
    // to a fixed RMS (the gain is the level of the place, not of its loudest moment), then the edges click-proofed
    let e = 0;
    for (const x of out.channels) for (let i = 0; i < n; i++) e += x[i] * x[i];
    const rms = Math.sqrt(e / (n * chs)) || 1,
      g = (num(o.gain) ? o.gain : 0.1) / rms,
      ev = envelope({ attack: 0.02, release: 0.02 }, dur);
    return shape(out, t => g * ev(t));
  }

  // ── data: a generator named by its type ──────────────────────────────────
  const GEN = { additive, noise, sub, swell, shepard, step, rustle, roomtone };
  const COMMON = ['type', 'dur', 'sr', 'channels', 'gain', 'seed'];
  const OPTIONS = {
    additive: COMMON.concat(['f', 'partials', 'env']),
    noise: COMMON.concat(['color', 'filter', 'env']),
    sub: COMMON.concat(['f', 'pulse', 'harmonics', 'env']),
    swell: COMMON.concat(['f', 'notes', 'from', 'to', 'curve', 'release']),
    shepard: COMMON.concat(['partials', 'direction', 'base', 'octaves', 'loop', 'tail']),
    step: COMMON.concat(['surface', 'weight', 'scuff']),
    rustle: COMMON.concat(['fabric', 'amount']),
    roomtone: COMMON.concat(['place']),
  };
  /** Levenshtein distance, for the did-you-mean of a misspelt type or option. */
  function lev(a, b) {
    const d = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      let prev = d[0];
      d[0] = i;
      for (let j = 1; j <= b.length; j++) {
        const t = d[j];
        d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
        prev = t;
      }
    }
    return d[b.length];
  }
  const nearest = (k, names) => names.map(n => [n, lev(String(k).toLowerCase(), n.toLowerCase())]).filter(x => x[1] <= 2).sort((a, b) => a[1] - b[1])[0];
  /** Every problem of a synth spec, as lines that begin with `where` (e.g. "sound.beds[0].synth"). */
  function check(spec, where = 'synth') {
    const out = [];
    if (!spec || typeof spec !== 'object' || Array.isArray(spec)) return [`${where}: a synth is an object { type: '${Object.keys(GEN).join("' | '")}', … } — got ${quote(spec)}`];
    if (!GEN[spec.type]) {
      const near = nearest(spec.type, Object.keys(GEN));
      return [`${where}.type: ${spec.type == null ? 'missing' : `no synth ${quote(spec.type)}`} — ${near ? `did you mean '${near[0]}'? (` : ''}use one of ${Object.keys(GEN).join(' ')}${near ? ')' : ''}`];
    }
    const known = OPTIONS[spec.type];
    for (const k of Object.keys(spec))
      if (!known.includes(k)) {
        const near = nearest(k, known);
        out.push(`${where}: ${spec.type} has no option '${k}' — ${near ? `did you mean '${near[0]}'? (` : ''}it takes ${known.filter(x => x !== 'type').join(', ')}${near ? ')' : ''}`);
      }
    const pos = k => spec[k] != null && !(num(spec[k]) && spec[k] > 0) && out.push(`${where}.${k}: a positive number — got ${quote(spec[k])}`);
    ['dur', 'sr', 'f', 'base', 'partials', 'octaves'].forEach(k => (k !== 'partials' || spec.type === 'shepard' ? pos(k) : 0));
    if (spec.dur > 600) out.push(`${where}.dur: ${spec.dur} s — a synth buffer is at most 600 s (loop a shorter one: loop: true)`);
    if (spec.channels != null && ![1, 2].includes(spec.channels)) out.push(`${where}.channels: 1 or 2 — got ${quote(spec.channels)}`);
    if (spec.gain != null && !(num(spec.gain) && spec.gain >= 0)) out.push(`${where}.gain: a level ≥ 0 (0.5 is the default) — got ${quote(spec.gain)}`);
    if (spec.type === 'noise' && spec.color != null && !['white', 'pink', 'brown'].includes(spec.color)) out.push(`${where}.color: white, pink or brown — got ${quote(spec.color)}`);
    if (spec.type === 'noise' && spec.filter != null) {
      const f = spec.filter;
      if (!f || typeof f !== 'object' || Array.isArray(f)) out.push(`${where}.filter: { type: 'lowpass', f: 800, q: 0.7 } — got ${quote(f)}`);
      else {
        if (f.type != null && !TYPES_F.includes(f.type)) out.push(`${where}.filter.type: ${quote(f.type)} — use one of ${TYPES_F.join(' ')}`);
        if (!(num(f.f) && f.f > 0) && !(Array.isArray(f.f) && f.f.length && f.f.every(p => Array.isArray(p) && num(p[0]) && num(p[1]) && p[1] > 0)))
          out.push(`${where}.filter.f: a frequency in Hz (800) or a sweep [[0, 200], [1.5, 4000]] — got ${quote(f.f)}`);
      }
    }
    if (spec.type === 'shepard') {
      if (spec.direction != null && !['up', 'down'].includes(spec.direction)) out.push(`${where}.direction: 'up' or 'down' — got ${quote(spec.direction)}`);
      const P = Math.round(spec.partials || 10),
        top = (spec.base || 20) * Math.pow(2, P),
        sr = spec.sr || SR;
      if (top >= sr / 2) out.push(`${where}: the top partial reaches ${Math.round(top)} Hz, over the ${sr / 2} Hz a ${sr} Hz buffer can hold — lower base (base · 2^partials < ${sr / 2}: base ${Math.floor(sr / 2 / Math.pow(2, P))} or less for ${P} partials)`);
    }
    if (spec.type === 'sub' && spec.pulse != null && !num(spec.pulse) && !(spec.pulse && typeof spec.pulse === 'object' && num(spec.pulse.rate)))
      out.push(`${where}.pulse: a rate in Hz (2) or { rate: 2, depth: 0.75, decay: 0.15 } — got ${quote(spec.pulse)}`);
    if (spec.type === 'step' && spec.surface != null && !SURFACES[spec.surface]) out.push(`${where}.surface: ${quote(spec.surface)} — use one of ${Object.keys(SURFACES).join(' ')}`);
    if (spec.type === 'rustle' && spec.fabric != null && !FABRICS[spec.fabric]) out.push(`${where}.fabric: ${quote(spec.fabric)} — use one of ${Object.keys(FABRICS).join(' ')}`);
    if (spec.type === 'roomtone' && spec.place != null && !PLACES.includes(spec.place)) out.push(`${where}.place: ${quote(spec.place)} — use one of ${PLACES.join(' ')}`);
    for (const k of ['weight', 'scuff', 'amount']) if (spec[k] != null && !(num(spec[k]) && spec[k] >= 0 && spec[k] <= 1)) out.push(`${where}.${k}: 0…1 — got ${quote(spec[k])}`);
    if (spec.env != null && spec.env !== false && !Array.isArray(spec.env) && typeof spec.env !== 'object') out.push(`${where}.env: { attack, decay, sustain, release } or [[t, level], …] — got ${quote(spec.env)}`);
    if (Array.isArray(spec.env) && !spec.env.every(p => Array.isArray(p) && num(p[0]) && num(p[1]))) out.push(`${where}.env: points [[t, level], …] with numbers — got ${quote(spec.env)}`);
    return out;
  }
  /** The generator a spec names, with the rest of the spec as its options. */
  function make(spec, extra) {
    const bad = check(spec);
    if (bad.length) throw new Error(bad[0]);
    return GEN[spec.type](Object.assign({}, spec, extra));
  }

  R.synth = { near: nearest, buffer, length, duration, envelope, additive, noise, sub, swell, shepard, cut, loop, mix, gain, fade, filter, normalize, seamless, closure, make, check, room, step, rustle, roomtone, SURFACES, FABRICS, PLACES, TYPES: Object.keys(GEN), OPTIONS, SR };
  if (R.extend)
    R.extend({
      id: 'synth',
      order: 58,
      about: 'Reel.synth — pure, bit-exact DSP on { sr, channels: [Float32Array] }: additive, noise, sub, swell, shepard (closes at its loop point), step, rustle, roomtone, room (a short reverb), cut (at zero crossings), loop, mix, gain, fade, filter (biquad), normalize, seamless',
      keys: { scene: [], video: [], meta: [] },
    });
})(typeof window !== 'undefined' ? window : globalThis);
