/* modules/reactive.js — audio-reactive visuals: what the soundtrack does, as a function of time (S.audio, `react:`) */
/**
 * The picture may answer the sound — a camera that shakes on the bass, a block that jumps on every hit, a world that
 * holds still while the music drops out. The sound is never measured in the browser (that would make a frame depend
 * on the machine): `reely analyze videos/x.scene.js` bounces the mix and each stem once, offline, and writes
 * videos/x.audio.json (reely-audio/1); `//@analysis x.audio.json` embeds it. Every reader below is a pure lookup in that
 * file at the scene's global time, interpolated between the video's frames.
 *
 *   S.audio.level(bus)              0…1 loudness (RMS) of the mix or a bus — normalised per bus: 1 is that bus's loudest frame
 *   S.audio.band('bass', bus)       0…1 energy of one band: bass (< 250 Hz) · mid (250 Hz – 2 kHz) · high (> 2 kHz)
 *   S.audio.onset(bus)              0…1 how hard something starts right now (spectral flux above its local mean)
 *   S.audio.wave(n, bus, span = 1)  the waveform of the last `span` seconds as n columns: a Float32Array
 *                                   [min0, max0, min1, max1, …] in −1…1 (1 is that bus's peak). One array per (n, bus),
 *                                   refilled on every call: copy it to keep it
 *   S.audio.silent(threshold, bus)  true while the mix (or a bus) is below `threshold` dBFS (default −45)
 *   S.audio.db(bus)                 the level in dBFS (−120 for digital silence)
 *   bus: 'mix' (default) · 'music' · 'fx' · 'voice' · 'bed' — the stems `reely render --stems` writes
 *   Reel.reactive.at(T, bus) → { level, bass, mid, high, onset, db, silent } at global seconds T (for tools)
 *
 * DECLARATIVE — `react:` next to `scenes` (the whole video) or on a scene (that scene; its parts win over the video's):
 *   react: {
 *     camera: { shake: 'bass', amount: 0.4, bus: 'mix' },   the camera shakes by amount × the feature (1: a strength-1 shake)
 *     block:  { scale: 'onset', amount: 0.05, bus: 'mix' }, every block grows by amount × the feature, about its box's centre
 *     world:  { freeze: 'silence', threshold: -45, min: 0.25 },   while the mix is below threshold dBFS for min seconds
 *   }                                                       or more, the frame holds the picture of the instant it fell silent
 * A feature is level · bass · mid · high · onset. The frozen frame is the whole frame (world, title, captions, texture):
 * a freeze-frame, and when the sound comes back the picture is where the clock is.
 *
 * Without //@analysis a reader (S.audio.*, Reel.reactive.*, `react:`) fails the build with the command that makes the
 * file; a stale file (the soundtrack changed since it was analysed: its audioSignature) is refused by build.py.
 */
(function (root) {
  'use strict';
  const R = root.Reel;
  const quote = v => JSON.stringify(v),
    num = v => typeof v === 'number' && isFinite(v),
    plain = v => !!v && typeof v === 'object' && !Array.isArray(v),
    clamp = v => (v < 0 ? 0 : v > 1 ? 1 : v);
  const BUSES = ['mix', 'music', 'fx', 'voice', 'bed'],
    FEATURES = ['level', 'bass', 'mid', 'high', 'onset'],
    BANDS = ['bass', 'mid', 'high'],
    SILENCE_DB = -45, // S.audio.silent / freeze: below this (dBFS) the soundtrack is silent
    FREEZE_MIN = 0.25, // a freeze needs at least this much silence (s): a gap between two notes is not a pause
    SHAKE_PX = 42, // a strength-1 shake (modules/camera.js SHAKE_PX)
    SHAKE_DEG = 1.1,
    PARTS = { camera: ['shake', 'amount', 'bus'], block: ['scale', 'amount', 'bus'], world: ['freeze', 'threshold', 'min'] };

  const metaOf = () => root.__PAGE_META__ || R.meta || root.__VIDEO_META__ || {};
  /** The file name the author is told to run `reely analyze` on, and the manifest name it writes. */
  function how() {
    const file = root.__SCENE_FILE__ || 'videos/<name>.scene.js',
      name = String(file)
        .split(/[\\/]/)
        .pop()
        .replace(/\.scene\.js$/, '');
    return `run \`reely analyze ${file}\` (it bounces the soundtrack once and writes ${name}.audio.json) and add //@analysis ${name}.audio.json to the scene file`;
  }

  // ── the data ─────────────────────────────────────────────────────────────
  const B64 = (() => {
    const t = new Int16Array(128).fill(-1),
      s = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    for (let i = 0; i < 64; i++) t[s.charCodeAt(i)] = i;
    return t;
  })();
  /** base64 → bytes (no atob: the same in the browser and in the build's node probe). */
  function unb64(str) {
    const s = String(str).replace(/=+$/, ''),
      out = new Uint8Array(Math.floor((s.length * 3) / 4));
    let o = 0;
    for (let i = 0; i < s.length; i += 4) {
      const a = B64[s.charCodeAt(i)],
        b = B64[s.charCodeAt(i + 1)],
        c = i + 2 < s.length ? B64[s.charCodeAt(i + 2)] : 0,
        d = i + 3 < s.length ? B64[s.charCodeAt(i + 3)] : 0;
      if (a < 0 || b < 0 || c < 0 || d < 0) throw new Error('reely-audio: a feature column is not base64 — write the file again with reely analyze');
      const n = (a << 18) | (b << 12) | (c << 6) | d;
      if (o < out.length) out[o++] = (n >> 16) & 255;
      if (o < out.length) out[o++] = (n >> 8) & 255;
      if (o < out.length) out[o++] = n & 255;
    }
    return out;
  }
  let DATA; // undefined: not decoded yet · null: no file in this build · { fps, frames, cols, D, loop, streams }
  /** The embedded analysis, decoded once. null when the page has none. */
  function data() {
    if (DATA !== undefined) return DATA;
    const raw = root.__AUDIO__;
    // `reely analyze` bounces a build made for the analysis (it cannot read what it is about to write): every reader is
    // silence there, which the soundtrack never depends on
    if (!raw && root.__AUDIO_PENDING__) return (DATA = { fps: 24, frames: 1, cols: 1, D: R.DURATION, loop: false, streams: {}, pending: true });
    if (!raw) return (DATA = null);
    const fps = +raw.fps,
      frames = +raw.frames,
      cols = +raw.columns,
      streams = {};
    for (const bus of Object.keys(raw.streams || {})) {
      const st = raw.streams[bus];
      if (st.silent) {
        streams[bus] = { silent: true };
        continue;
      }
      const one = { silent: false, scale: st.scale || {} };
      for (const f of FEATURES) one[f] = unb64(st[f]);
      const w = unb64(st.wave);
      one.wave = new Int8Array(w.buffer, w.byteOffset, w.length);
      if (one.level.length !== frames || one.wave.length !== frames * cols * 2)
        throw new Error(`reely-audio: the ${bus} stream has ${one.level.length} frames, the file says ${frames} — write it again with reely analyze`);
      streams[bus] = one;
    }
    DATA = { fps, frames, cols, D: +raw.duration, loop: metaOf().loop === 'on', streams };
    return DATA;
  }
  /** Does this build carry an analysis? */
  const has = () => !!data();
  function need(who) {
    const d = data();
    if (!d) throw new Error(`${who}: this video has no audio analysis — ${how()}`);
    return d;
  }
  function stream(who, bus) {
    const b = bus == null ? 'mix' : bus;
    if (!BUSES.includes(b)) throw new Error(`${who}: no bus ${quote(bus)} — the analysis has ${BUSES.join(', ')}`);
    const d = need(who),
      s = d.streams[b];
    if (s) return s;
    if (d.pending) return SILENT;
    throw new Error(`${who}: the analysis has no ${b} stream (it was made with --mix-only) — ${how().replace(/ and add .*$/, '')} without --mix-only`);
  }
  const SILENT = { silent: true };
  /** Linear interpolation of a byte column at global T (frame k is the instant k / fps). A loop reads across its wrap. */
  function sample(d, col, T, signed) {
    if (!num(T)) T = 0;
    let x = T * d.fps;
    const n = d.frames;
    if (d.loop) x = ((x % n) + n) % n;
    else x = x < 0 ? 0 : x > n - 1 ? n - 1 : x;
    const k = Math.floor(x),
      f = x - k,
      k1 = k + 1 < n ? k + 1 : d.loop ? 0 : n - 1,
      a = col[k],
      b = col[k1];
    return signed ? a + (b - a) * f : (a + (b - a) * f) / 255;
  }
  function level(T, bus, who = 'Reel.reactive.level') {
    const s = stream(who, bus);
    return s.silent ? 0 : sample(data(), s.level, T);
  }
  function band(T, name, bus, who = 'Reel.reactive.band') {
    if (!BANDS.includes(name)) throw new Error(`${who}: no band ${quote(name)} — write 'bass' (< 250 Hz), 'mid' (250 Hz – 2 kHz) or 'high' (> 2 kHz)`);
    const s = stream(who, bus);
    return s.silent ? 0 : sample(data(), s[name], T);
  }
  function onset(T, bus, who = 'Reel.reactive.onset') {
    const s = stream(who, bus);
    return s.silent ? 0 : sample(data(), s.onset, T);
  }
  /** dBFS of a bus at T: the normalised level times its stored scale (the loudest frame's RMS). */
  function db(T, bus, who = 'Reel.reactive.db') {
    const s = stream(who, bus);
    if (s.silent) return -120;
    const v = sample(data(), s.level, T) * (s.scale.level || 0);
    return v > 1e-6 ? 20 * Math.log10(v) : -120;
  }
  function silent(T, threshold, bus, who = 'Reel.reactive.silent') {
    if (threshold != null && !num(threshold)) throw new Error(`${who}: threshold is dBFS, a number such as -45 — got ${quote(threshold)}`);
    return db(T, bus, who) < (threshold == null ? SILENCE_DB : threshold);
  }
  /** A feature by name (level bass mid high onset) at T. */
  function feature(T, name, bus) {
    return name === 'level' ? level(T, bus) : name === 'onset' ? onset(T, bus) : band(T, name, bus);
  }
  const WAVES = new Map(); // (n|bus) → the Float32Array wave() refills
  /** n columns [min, max, …] of the last `span` seconds before T. */
  function wave(T, n, bus, span, who = 'Reel.reactive.wave') {
    if (!(Number.isInteger(n) && n >= 1 && n <= 4096)) throw new Error(`${who}: n is how many columns, a whole number 1…4096 — got ${quote(n)}`);
    if (span != null && !(num(span) && span > 0)) throw new Error(`${who}: span is seconds above 0 — got ${quote(span)}`);
    const s = stream(who, bus),
      key = n + '|' + (bus || 'mix');
    let out = WAVES.get(key);
    if (!out) WAVES.set(key, (out = new Float32Array(2 * n)));
    if (s.silent) return out.fill(0);
    const d = data(),
      per = d.fps * d.cols, // stored columns per second
      total = d.frames * d.cols,
      len = span == null ? 1 : span,
      t0 = (num(T) ? T : 0) - len;
    for (let j = 0; j < n; j++) {
      let a = Math.floor((t0 + (j * len) / n) * per),
        b = Math.max(a + 1, Math.floor((t0 + ((j + 1) * len) / n) * per));
      let lo = 127,
        hi = -127;
      for (let c = a; c < b; c++) {
        let k = c;
        if (d.loop) k = ((k % total) + total) % total;
        else if (k < 0 || k >= total) continue;
        const mn = s.wave[2 * k],
          mx = s.wave[2 * k + 1];
        if (mn < lo) lo = mn;
        if (mx > hi) hi = mx;
      }
      out[2 * j] = hi < lo ? 0 : lo / 127;
      out[2 * j + 1] = hi < lo ? 0 : hi / 127;
    }
    return out;
  }
  /** Everything at T for one bus (tools, tests). */
  function at(T, bus) {
    return { level: level(T, bus), bass: band(T, 'bass', bus), mid: band(T, 'mid', bus), high: band(T, 'high', bus), onset: onset(T, bus), db: db(T, bus), silent: silent(T, null, bus) };
  }

  // ── `react:` ─────────────────────────────────────────────────────────────
  /** One line per problem of a `react` value at `where`. */
  function reactProblems(v, where) {
    const out = [];
    if (v == null) return out;
    if (!plain(v)) return [`${where}: react must be an object such as { camera: { shake: 'bass', amount: 0.4 } } — got ${quote(v)}`];
    for (const k of Object.keys(v)) {
      if (!PARTS[k]) {
        out.push(`${where}.${k}: react has camera, block and world — got ${quote(k)}`);
        continue;
      }
      const p = v[k],
        at = `${where}.${k}`;
      if (!plain(p)) {
        out.push(`${at}: must be an object, e.g. ${k === 'camera' ? "{ shake: 'bass', amount: 0.4 }" : k === 'block' ? "{ scale: 'onset', amount: 0.05 }" : "{ freeze: 'silence' }"} — got ${quote(p)}`);
        continue;
      }
      for (const q of Object.keys(p)) if (!PARTS[k].includes(q)) out.push(`${at}: no key ${quote(q)} — ${k} takes ${PARTS[k].join(', ')}`);
      if (k === 'world') {
        if (p.freeze !== 'silence') out.push(`${at}.freeze: write 'silence' (the world holds still while the mix is silent) — got ${quote(p.freeze)}`);
        if (p.threshold != null && !(num(p.threshold) && p.threshold < 0 && p.threshold > -120))
          out.push(`${at}.threshold: dBFS below which the mix is silent, between -120 and 0, e.g. -45 — got ${quote(p.threshold)}`);
        if (p.min != null && !(num(p.min) && p.min >= 0 && p.min <= 10)) out.push(`${at}.min: seconds of silence a freeze needs, 0…10 (default ${FREEZE_MIN}) — got ${quote(p.min)}`);
        continue;
      }
      const src = k === 'camera' ? 'shake' : 'scale';
      if (!FEATURES.includes(p[src])) out.push(`${at}.${src}: the feature it follows — ${FEATURES.join(', ')} — got ${quote(p[src])}`);
      const lim = k === 'camera' ? 2 : 0.5;
      if (p.amount != null && !(num(p.amount) && p.amount >= 0 && p.amount <= lim))
        out.push(`${at}.amount: ${k === 'camera' ? 'the shake at full feature, 0…2 (1: a strength-1 shake)' : 'how much the block grows at full feature, 0…0.5 (0.05: 5 %)'} — got ${quote(p.amount)}`);
      if (p.bus != null && !BUSES.includes(p.bus)) out.push(`${at}.bus: one of ${BUSES.join(', ')} — got ${quote(p.bus)}`);
    }
    return out;
  }
  const videoOf = () => R._video || {};
  /** The `react` part in force in scene i: the scene's own, else the video's. */
  function partIn(i, part) {
    const v = videoOf(),
      sc = Array.isArray(v.scenes) ? v.scenes[i] : null,
      own = plain(sc) && plain(sc.react) ? sc.react[part] : undefined;
    if (own !== undefined) return own;
    return plain(v.react) ? v.react[part] : undefined;
  }
  /** Does the video use `react:` anywhere? → the parts it names. */
  function used(video) {
    const v = video || videoOf(),
      parts = new Set(),
      add = r => plain(r) && Object.keys(r).forEach(k => parts.add(k));
    add(v.react);
    (Array.isArray(v.scenes) ? v.scenes : []).forEach(s => plain(s) && add(s.react));
    return parts;
  }

  // the freeze: runs of silence [a, b) and the scene in which each starts (made at boot from the mix's level)
  let RUNS = [];
  function freezeRuns() {
    const d = data(),
      out = [];
    if (!d || !used().has('world')) return out;
    const n = d.frames,
      st = R.SCENE_STARTS,
      sceneAt = T => {
        let i = 0;
        while (i < R.SCENES - 1 && T + 1e-9 >= st[i + 1]) i++;
        return i;
      };
    let k = 0;
    while (k < n) {
      const T = k / d.fps,
        p = partIn(sceneAt(T), 'world');
      if (!plain(p)) {
        k++;
        continue;
      }
      const th = p.threshold == null ? SILENCE_DB : p.threshold,
        min = p.min == null ? FREEZE_MIN : p.min;
      if (!silent(T, th)) {
        k++;
        continue;
      }
      let e = k;
      while (e < n && silent(e / d.fps, th)) e++;
      const a = k / d.fps,
        b = e < n ? e / d.fps : R.DURATION;
      // the silence before the first sound and after the last (the opening, the closing fade) is not a pause: freezing
      // there would hold the opening wipe on its first frame, or the last picture over the fade-out
      const edge = metaOf().loop !== 'on' && (k === 0 || e >= n);
      if (!edge && b - a >= min - 1e-9) out.push({ a, b });
      k = e;
    }
    return out;
  }
  /** The time a frame at global T shows: the instant its silence began while frozen, else T. */
  function shown(T) {
    for (const r of RUNS) if (T > r.a && T < r.b) return r.a;
    return T;
  }

  /** A seeded shake wander −1…1 that closes over a loop. */
  const wander = (T, seed, speed) => (metaOf().loop === 'on' && R.loop && R.loop.noise ? R.loop.noise(T, { seed, speed }) : R.noise.wob(T, seed, speed));
  function shakeMod(state, T, S) {
    const p = partIn(S.i, 'camera');
    if (!plain(p)) return state;
    const v = (p.amount == null ? 0.4 : p.amount) * feature(T, p.shake, p.bus);
    if (!(v > 0)) return state;
    state.sx += SHAKE_PX * v * wander(T, 11, 9);
    state.sy += SHAKE_PX * v * wander(T, 23, 9);
    state.sr += SHAKE_DEG * v * wander(T, 37, 7);
    state.shake = Math.max(state.shake || 0, Math.min(1, v));
    return state;
  }
  /** blocks.js asks every scaler for a factor on a block's size (1: none). */
  function blockScale(S, spec) {
    const p = partIn(S.i, 'block');
    if (!plain(p)) return 1;
    return 1 + (p.amount == null ? 0.05 : p.amount) * feature(S.T, p.scale, p.bus);
  }

  // ── the extension ────────────────────────────────────────────────────────
  const api = { has, data, level, band, onset, wave, db, silent, at, feature, shown, reactProblems, used, BUSES, FEATURES, SILENCE_DB, runs: () => RUNS.slice() };
  const def = R.extend({
    id: 'reactive',
    order: 45,
    about:
      "audio-reactive visuals — S.audio.level / band / onset / wave / silent read `reely analyze`'s per-frame analysis of the mix and the stems (//@analysis x.audio.json), a pure lookup at the frame's time; `react: { camera: { shake: 'bass' }, block: { scale: 'onset' }, world: { freeze: 'silence' } }`",
    keys: { video: ['react'], scene: ['react'], meta: ['analysis'] },
    boot() {
      DATA = undefined;
      WAVES.clear();
      const parts = used();
      if (parts.size) need('react'); // a `react` without an analysis cannot be drawn: say it before the first frame
      RUNS = freezeRuns();
      // a re-boot (another video on the same page) starts clean
      if (R.camera && R.camera.modify) R.camera.modify('reactive', null);
      const sc = R.blocks && R.blocks.scalers;
      if (sc && sc.includes(blockScale)) sc.splice(sc.indexOf(blockScale), 1);
      if (parts.has('camera') && R.camera && R.camera.modify) R.camera.modify('reactive', shakeMod);
      if (parts.has('block') && R.blocks && R.blocks.scalers && !R.blocks.scalers.includes(blockScale)) R.blocks.scalers.push(blockScale);
    },
    /** S.audio: the readers at the scene's own global time. */
    scene(S) {
      if ('audio' in S) return;
      const w = `scene ${S.i + 1}: S.audio`;
      S.audio = {
        level: bus => level(S.T, bus, w + '.level'),
        band: (name, bus) => band(S.T, name, bus, w + '.band'),
        onset: bus => onset(S.T, bus, w + '.onset'),
        wave: (n, bus, span) => wave(S.T, n, bus, span, w + '.wave'),
        silent: (threshold, bus) => silent(S.T, threshold, bus, w + '.silent'),
        db: bus => db(S.T, bus, w + '.db'),
      };
    },
    /** Build time: the `react` keys, and an analysis for them to read (build.py checks the file itself). */
    validate(video, env) {
      const out = [];
      if (!video || typeof video !== 'object') return out;
      out.push(...reactProblems(video.react, 'react'));
      (Array.isArray(video.scenes) ? video.scenes : []).forEach((s, i) => plain(s) && out.push(...reactProblems(s.react, `scene ${i + 1}: react`)));
      const meta = (env && env.meta) || metaOf();
      if (!out.length && used(video).size && !meta.analysis) out.push(`react: reads the soundtrack, and this video has no audio analysis — ${how()}`);
      return out;
    },
    /** record.py's scene cache: the analysis a reactive frame reads ('' without one: fingerprints stay as they were). */
    fingerprint() {
      const raw = root.__AUDIO__;
      return raw ? `|audio:${raw.audioSignature || ''}:${raw.frames}` : '';
    },
  });
  for (const k of Object.keys(api)) if (!(k in def)) def[k] = api[k];
  R.reactive = def;

  // The freeze is a frame hook: it exists only in a build that carries an analysis (a frame hook changes how every frame
  // is painted — the page colour first — so a video without //@analysis must not have one).
  if (root.__AUDIO__)
    R.extend({
      id: 'reactive-freeze',
      order: 5,
      about: "react.world.freeze: while the soundtrack is silent the frame holds the picture of the instant it fell silent (modules/reactive.js)",
      frame(ctx, F, next) {
        const T = F.T,
          to = RUNS.length ? shown(T) : T;
        if (to === T) return next();
        const was = [F.t, F.T, F.i, F.local],
          i = R.internals.sceneAt(to);
        F.t = F.T = to;
        F.i = i;
        F.local = Math.max(0, to - R.SCENE_STARTS[i]);
        try {
          next();
        } finally {
          [F.t, F.T, F.i, F.local] = was;
        }
      },
    });
})(typeof window !== 'undefined' ? window : globalThis);
