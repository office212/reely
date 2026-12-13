/* modules/sound.js — sound design as scene data: beds, cues and samples on the video's timeline */
/**
 * SOUND — what a video sounds like, written as data next to `scenes` (and, scene-local, on a scene):
 *
 *   sound: {
 *     beds: [{ id: 'rise', synth: { type: 'shepard', partials: 10, direction: 'up', base: 20 }, from: '@start', to: '@end',
 *              gain: 0.5, bus: 'bed', pan: 0, fade: [0.5, 1], lanes: [['@start', -9], ['2:@stop', 0, 'inQuad']] }],
 *     cues: [{ at: '2:@stop', synth: { type: 'noise', color: 'white', dur: 0.18 }, gain: 0.7 },
 *            { at: '3:@again-0.1', fx: 'glassPing', pitch: 1.2 },
 *            { at: '1:@start', sample: 'count', bus: 'bed', gain: 0.25 }],
 *     samples: { count: { from: 'narration', cut: ['2:@three', '2:@one.end'], zeroCross: true, loop: 2 } },
 *   }
 *
 * BEDS   a sustained layer from `from` to `to` (default: the whole video; on a scene: the whole scene). `synth` is a
 *        Reel.synth spec ({ type, …options }); its `dur` defaults to the bed's length, so a Shepard bed of the video's
 *        length closes on itself. A buffer shorter than its bed loops (a Shepard loop closes by itself; any other synth is
 *        made seamless with a 50 ms crossfade). gain (linear, default 1), bus ('bed' default · music fx voice), pan
 *        (−1…1), fade (seconds, or [in, out]; default 10 ms — 0 at the edges of a //@loop on video, where the bed runs on
 *        through the wrap), lanes [[time, dB, ease], …] of its own (on top of the bus's lane), rate (playback speed).
 * CUES   one sound at `at`: a `synth` spec, an `fx` name from the effect library (with `pitch`), or a `sample` by name.
 *        gain, pan, bus (default 'fx'; an fx cue plays on fx), rate. A bed or a cue may name a `source` — a track id or a
 *        point { x, y, depth } — and is then panned where that is on screen (modules/foley.js: spatial sound).
 * SAMPLES   named buffers a cue plays: { from: 'narration', cut: [t0, t1], zeroCross, loop: n, fade } — a piece of the
 *        narration's own audio (global times; zeroCross moves each edge onto a rising zero crossing; loop repeats it n
 *        times, bit-identically) — or { synth: { … } }. Only at video level.
 *
 * Times: video level — global specs (Reel.timeAt: 12.5, '3:@word', '@start', '@end', '@beat#12'); on a scene — scene-local
 * (seconds or '@word'). Everything becomes audio.js events: { type: 'buffer', key, t, end, gain, loop, bus, pan, rate,
 * fadeIn, fadeOut, lanes } for synth and sample sounds (the buffers are made with Reel.synth when the mix is first
 * rendered, the samples from the decoded narration), { type: 'fx', … } for effect cues. A video without `sound` composes
 * exactly as before.
 *
 * This module also registers the `mix` keys audio.js reads beyond the bus levels — bed duck lanes mute stingers — and
 * checks them (Reel.audio.resolveMix).
 */
(function (root) {
  'use strict';
  const R = root.Reel;
  const BUSES = ['music', 'fx', 'voice', 'bed'],
    LEVEL = ['beds', 'cues', 'samples'],
    BED = ['id', 'synth', 'file', 'from', 'to', 'gain', 'bus', 'pan', 'fade', 'lanes', 'rate', 'source'],
    CUE = ['at', 'synth', 'fx', 'sample', 'gain', 'pan', 'bus', 'pitch', 'rate', 'source'],
    SAMPLE = ['from', 'cut', 'zeroCross', 'loop', 'fade', 'synth'],
    quote = v => (typeof v === 'string' ? `'${v}'` : JSON.stringify(v)),
    num = v => typeof v === 'number' && isFinite(v),
    isObj = v => v && typeof v === 'object' && !Array.isArray(v);
  const near = (k, names) => (R.synth && R.synth.near ? R.synth.near(k, names) : null);
  const unknown = (out, o, keys, where, what) => {
    for (const k of Object.keys(o))
      if (!keys.includes(k)) {
        const n = near(k, keys);
        out.push(`${where}: ${what} has no key '${k}' — ${n ? `did you mean '${n[0]}'? (` : ''}it takes ${keys.join(', ')}${n ? ')' : ''}`);
      }
  };

  /**
   * The whole sound of a video as audio.js events: { events, recipes, problems }. `ctx` = { timeAt, timeOf, STARTS, DURS,
   * DURATION, voice (the narration has audio), loop (//@loop on) }. Problems are one line each; with any, `events` may be
   * incomplete — the build refuses the video, and audio.js's init throws the first one.
   */
  function plan(video, ctx) {
    const out = { events: [], recipes: {}, problems: [] },
      bad = p => out.problems.push(p),
      levels = [];
    if (!video || typeof video !== 'object') return out;
    if (video.sound != null) levels.push({ spec: video.sound, i: null, where: 'sound' });
    (Array.isArray(video.scenes) ? video.scenes : []).forEach((sc, i) => {
      if (sc && typeof sc === 'object' && sc.sound != null) levels.push({ spec: sc.sound, i, where: `scene ${i + 1} sound` });
    });
    if (!levels.length) return out;
    const samples = {};
    for (const L of levels) {
      const { spec, i, where } = L;
      if (!isObj(spec)) {
        bad(`${where}: an object { beds: [ … ], cues: [ … ]${i == null ? ', samples: { … }' : ''} } — got ${JSON.stringify(spec)}`);
        continue;
      }
      unknown(out.problems, spec, LEVEL, where, '`sound`');
      const lo = i == null ? 0 : ctx.STARTS[i],
        hi = i == null ? ctx.DURATION : ctx.STARTS[i] + ctx.DURS[i];
      // a time of this level → global seconds (or undefined, with the problem reported)
      const time = (v, path) => {
        try {
          if (num(v)) return i == null ? v : lo + v;
          if (typeof v !== 'string') throw new Error(`a time — seconds or an anchor ('${i == null ? '2:@word' : '@word'}') — got ${JSON.stringify(v)}`);
          return i == null ? ctx.timeAt(v) : lo + ctx.timeOf(i, v);
        } catch (e) {
          bad(`${path}: ${String(e.message).replace(/^scene \d+: /, '')}`);
          return undefined;
        }
      };
      const lanes = (rows, path) => {
        if (rows == null) return null;
        if (!Array.isArray(rows) || !rows.length) {
          bad(`${path}: rows [[time, dB, ease], …] — got ${JSON.stringify(rows)}`);
          return null;
        }
        const got = R.audio && R.audio.resolveLane ? R.audio.resolveLane(rows, path, (v, p) => time(v, p)) : { rows: [], problems: [] };
        got.problems.forEach(bad);
        return got.rows;
      };
      if (spec.samples != null) {
        if (i != null) bad(`${where}.samples: samples are named once for the whole video — move them to the video's own \`sound: { samples }\` (a scene's cues play them by name)`);
        else if (!isObj(spec.samples)) bad(`${where}.samples: an object of named samples { count: { from: 'narration', cut: ['2:@three', '2:@one.end'] } } — got ${JSON.stringify(spec.samples)}`);
        else
          for (const [name, s] of Object.entries(spec.samples)) {
            const p = `${where}.samples.${name}`;
            if (!isObj(s)) {
              bad(`${p}: { from: 'narration', cut: [t0, t1] } or { synth: { … } } — got ${JSON.stringify(s)}`);
              continue;
            }
            unknown(out.problems, s, SAMPLE, p, 'a sample');
            if (s.loop != null && !(Number.isInteger(s.loop) && s.loop >= 1 && s.loop <= 64)) bad(`${p}.loop: how many times it plays, a whole number 1–64 — got ${JSON.stringify(s.loop)}`);
            if (s.fade != null && !(num(s.fade) && s.fade >= 0 && s.fade <= 1)) bad(`${p}.fade: seconds at each end, 0–1 — got ${JSON.stringify(s.fade)} (zeroCross: true needs none)`);
            if (s.synth != null) {
              if (s.from != null || s.cut != null) bad(`${p}: a sample is cut from the narration ({ from, cut }) or made by a synth ({ synth }) — not both`);
              const pr = R.synth.check(s.synth, `${p}.synth`);
              pr.forEach(bad);
              if (!pr.length) samples[name] = recipe(out, { kind: 'synth', spec: s.synth, loop: s.loop || 1, fade: s.fade || 0 });
              continue;
            }
            if (s.from !== 'narration') {
              bad(`${p}.from: ${s.from == null ? 'missing' : JSON.stringify(s.from)} — a sample comes from: 'narration' (with cut: [t0, t1]), or write synth: { … } instead`);
              continue;
            }
            if (!ctx.voice) {
              bad(`${p}: from: 'narration' cuts the narration's audio, and this video has none — \`reely narrate\` records it (an --estimate manifest has timings only)`);
              continue;
            }
            if (!Array.isArray(s.cut) || s.cut.length !== 2) {
              bad(`${p}.cut: [from, to] — two global times, e.g. ['2:@three', '2:@one.end'] — got ${JSON.stringify(s.cut)}`);
              continue;
            }
            const t0 = time(s.cut[0], `${p}.cut[0]`),
              t1 = time(s.cut[1], `${p}.cut[1]`);
            if (t0 === undefined || t1 === undefined) continue;
            if (!(t1 > t0)) {
              bad(`${p}.cut: ${quote(s.cut[0])} is ${t0.toFixed(3)} s and ${quote(s.cut[1])} is ${t1.toFixed(3)} s — the cut must end after it starts (the end of a word: '@word.end')`);
              continue;
            }
            samples[name] = recipe(out, { kind: 'narration', t0, t1, zeroCross: !!s.zeroCross, loop: s.loop || 1, fade: s.fade || 0 });
          }
      }
      if (spec.beds != null && !Array.isArray(spec.beds)) bad(`${where}.beds: a list [{ synth: { … }, from, to, gain }, …] — got ${JSON.stringify(spec.beds)}`);
      (Array.isArray(spec.beds) ? spec.beds : []).forEach((b, k) => {
        const p = `${where}.beds[${k}]${b && b.id ? ` ('${b.id}')` : ''}`;
        if (!isObj(b)) return bad(`${p}: { synth: { type: 'noise', … }, from, to, gain } — got ${JSON.stringify(b)}`);
        unknown(out.problems, b, BED, p, 'a bed');
        if (b.file != null) return bad(`${p}.file: a bed from an audio file is not built yet (the build does not embed it) — make the bed with synth: { type: … }, or use //@music file= for a whole track`);
        if (b.synth == null) return bad(`${p}: a bed needs synth: { type: '${R.synth.TYPES.join("' | '")}', … }`);
        const pr = R.synth.check(b.synth, `${p}.synth`);
        pr.forEach(bad);
        const from = b.from == null ? lo : time(b.from, `${p}.from`),
          to = b.to == null ? hi : time(b.to, `${p}.to`);
        common(out, b, p, 'bed');
        if (from === undefined || to === undefined || pr.length) return;
        if (!(to > from + 0.01)) return bad(`${p}: from ${from.toFixed(3)} s to ${to.toFixed(3)} s is empty — a bed ends after it starts`);
        const span = to - from,
          dur = num(b.synth.dur) ? b.synth.dur : Math.min(600, span),
          loops = dur < span - 1e-6,
          spec2 = Object.assign({}, b.synth, { dur }),
          f = b.fade == null ? null : Array.isArray(b.fade) ? b.fade : [b.fade, b.fade];
        if (b.fade != null && !(f.length === 2 && f.every(x => num(x) && x >= 0) && f[0] + f[1] <= span + 1e-6)) return bad(`${p}.fade: seconds — one number, or [in, out] — that fit in the bed's ${span.toFixed(2)} s — got ${JSON.stringify(b.fade)}`);
        const edge = (t, e) => ctx.loop && Math.abs(t - e) < 1e-6, // in a loop a bed that reaches the video's edge runs through the wrap
          fin = f ? f[0] : edge(from, 0) ? 0 : 0.01,
          fout = f ? f[1] : edge(to, ctx.DURATION) ? 0 : 0.01;
        const key = recipe(out, { kind: 'synth', spec: spec2, seamless: loops && spec2.type !== 'shepard' ? 0.05 : 0 });
        out.events.push(Object.assign({ type: 'buffer', key, t: from, end: to, gain: num(b.gain) ? b.gain : 1, bus: b.bus || 'bed', pan: b.pan || 0, rate: b.rate || 1, loop: loops, fadeIn: fin, fadeOut: fout, lanes: lanes(b.lanes, `${p}.lanes`), id: b.id || null, bed: true }, src(b)));
      });
      if (spec.cues != null && !Array.isArray(spec.cues)) bad(`${where}.cues: a list [{ at, fx | synth | sample, gain }, …] — got ${JSON.stringify(spec.cues)}`);
      (Array.isArray(spec.cues) ? spec.cues : []).forEach((c, k) => {
        const p = `${where}.cues[${k}]`;
        if (!isObj(c)) return bad(`${p}: { at: '2:@word', fx: 'pop' } (or synth: { … }, or sample: 'name') — got ${JSON.stringify(c)}`);
        unknown(out.problems, c, CUE, p, 'a cue');
        const kinds = ['synth', 'fx', 'sample'].filter(x => c[x] != null);
        if (kinds.length !== 1) return bad(`${p}: a cue plays one sound — fx: 'pop', synth: { type, … } or sample: 'name' — ${kinds.length ? `got ${kinds.join(' and ')}` : 'got none'}`);
        if (c.at == null) return bad(`${p}.at: when it sounds is missing — e.g. at: '${i == null ? '2:@word' : '@word'}'`);
        let t = time(c.at, `${p}.at`);
        if (t !== undefined && !(t >= 0 && t < ctx.DURATION - 1e-6)) {
          // a sound at (or past) the video's last instant would never be heard: say so instead of dropping it
          bad(`${p}.at: ${quote(c.at)} is ${t.toFixed(3)} s — the video runs 0–${ctx.DURATION.toFixed(3)} s, so it would never sound; write a time inside it (e.g. '@end-0.3')`);
          t = undefined;
        }
        common(out, c, p, 'cue');
        if (c.fx != null) {
          const FX = (R.audio && R.audio.FX) || {};
          if (!FX[c.fx]) {
            const n = near(c.fx, Object.keys(FX));
            return bad(`${p}.fx: no sound effect ${quote(c.fx)} — ${n ? `did you mean '${n[0]}'? (` : ''}the effects: ${Object.keys(FX).join(' ')}${n ? ')' : ''}`);
          }
          if (c.bus != null && c.bus !== 'fx') return bad(`${p}.bus: an fx cue plays on the fx bus — leave bus out (got ${quote(c.bus)}), or play a synth or a sample on '${c.bus}'`);
          if (c.rate != null) return bad(`${p}.rate: an fx cue takes pitch (1 = as written), not rate`);
          if (t !== undefined) out.events.push(Object.assign({ type: 'fx', fx: c.fx, t, gain: c.gain, pan: c.pan, pitch: c.pitch }, src(c)));
          return;
        }
        if (c.pitch != null) return bad(`${p}.pitch: pitch belongs to an fx cue — a synth or a sample plays faster or slower with rate (2 = an octave up)`);
        let key;
        if (c.synth != null) {
          const pr = R.synth.check(c.synth, `${p}.synth`);
          if (pr.length) return pr.forEach(bad);
          key = recipe(out, { kind: 'synth', spec: c.synth });
        } else {
          if (typeof c.sample !== 'string') return bad(`${p}.sample: the name of one of sound.samples — got ${JSON.stringify(c.sample)}`);
          key = { pending: c.sample, path: `${p}.sample` }; // samples may be named after the cue that plays them: resolved below
        }
        if (t !== undefined) out.events.push(Object.assign({ type: 'buffer', key, t, gain: num(c.gain) ? c.gain : 1, bus: c.bus || 'fx', pan: c.pan || 0, rate: c.rate || 1, loop: false }, src(c)));
      });
    }
    // cues name samples: every name must be one of sound.samples
    const names = Object.keys((isObj(video.sound) && isObj(video.sound.samples) && video.sound.samples) || {});
    out.events = out.events.filter(e => {
      if (!e.key || typeof e.key !== 'object') return true;
      if (samples[e.key.pending]) {
        e.key = samples[e.key.pending];
        return true;
      }
      if (!names.includes(e.key.pending)) {
        const n = near(e.key.pending, names);
        bad(`${e.key.path}: no sample ${quote(e.key.pending)} — ${names.length ? `${n ? `did you mean '${n[0]}'? (` : ''}the samples: ${names.join(', ')}${n ? ')' : ''}` : 'name it in the video\'s sound.samples: { name: { from: \'narration\', cut: [t0, t1] } }'}`);
      }
      return false; // a sample with a problem of its own: that problem says why
    });
    return out;
  }
  /** A bed's or cue's `source` (modules/foley.js places it on screen; checked there): carried only when written. */
  const src = o => (o.source != null ? { source: o.source } : {});
  /** The checks a bed and a cue share: gain, pan, bus, rate. */
  function common(out, o, p, what) {
    const bad = s => out.problems.push(s);
    if (o.gain != null && !(num(o.gain) && o.gain >= 0 && o.gain <= 8)) bad(`${p}.gain: a linear level 0–8 (1 = as made; 0.5 ≈ −6 dB) — got ${JSON.stringify(o.gain)}`);
    if (o.pan != null && !(num(o.pan) && o.pan >= -1 && o.pan <= 1)) bad(`${p}.pan: −1 (left) … 1 (right) — got ${JSON.stringify(o.pan)}`);
    if (o.rate != null && !(num(o.rate) && o.rate > 0.05 && o.rate <= 8)) bad(`${p}.rate: playback speed, 0.05–8 (1 = as made, 2 = an octave up) — got ${JSON.stringify(o.rate)}`);
    if (o.bus != null && !BUSES.includes(o.bus)) {
      const n = near(o.bus, BUSES);
      bad(`${p}.bus: no bus ${quote(o.bus)} — ${n ? `did you mean '${n[0]}'? (` : ''}the buses: ${BUSES.join(' ')}${n ? ')' : ''}${what === 'bed' ? ' (a bed plays on bed by default)' : ''}`);
    }
  }
  /** One buffer recipe, keyed by what makes it (the same synth twice is made once). → its key. */
  function recipe(out, r) {
    const key = (r.kind === 'synth' ? 'synth:' : 'narration:') + JSON.stringify(r);
    out.recipes[key] = r;
    return key;
  }

  /** What audio.js and the build hand plan(): the engine's time functions and the video's shape. */
  function contextOf(env) {
    const meta = (env && env.meta) || root.__PAGE_META__ || root.__VIDEO_META__ || {},
      nar = env ? env.narration : null;
    return {
      timeAt: (env && env.timeAt) || R.timeAt,
      timeOf: (env && env.timeOf) || R.timeOf,
      STARTS: (env && env.STARTS) || R.SCENE_STARTS,
      DURS: (env && env.DURS) || R.SCENE_DURS,
      DURATION: env && num(env.DURATION) ? env.DURATION : R.DURATION,
      voice: env && 'voice' in env ? !!env.voice : !!(nar && nar.audio) || !!root.__NARRATION__,
      loop: meta.loop === 'on' || (env && env.loop === true),
    };
  }

  R.sound = { plan: (video, env) => plan(video, contextOf(env)), BUSES };
  R.extend({
    id: 'sound',
    order: 60,
    about: 'sound design as data: `sound: { beds, cues, samples }` (Reel.synth buffers, effects, cuts of the narration) on the video\'s timeline, and the `mix` keys bed duck lanes mute stingers that audio.js reads',
    keys: { video: ['sound'], scene: ['sound'], audio: ['sound'], mix: ['bed', 'breathe', 'duck', 'fxUnder', 'lanes', 'mute', 'stingers'], meta: ['loop'] },
    validate(video, env) {
      const out = plan(video, contextOf(env)).problems;
      if (R.audio && R.audio.resolveMix && video && video.mix && typeof video.mix === 'object' && !Array.isArray(video.mix))
        for (const p of R.audio.resolveMix(video.mix, { timeAt: env.timeAt, DURATION: env.DURATION }).problems) out.push(p);
      return out;
    },
  });
})(typeof window !== 'undefined' ? window : globalThis);
