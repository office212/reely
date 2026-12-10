/* modules/beats.js — the beat grid of the music: where every beat, bar line and accent falls, as a pure function of time.
 *
 * ONE grid per video, built the first time something asks for it:
 *   the generative score   analytic: the composer's own tempo (the same rule audio.js applies: //@music tempo, else the
 *                          mood's; with lock=on rounded so whole bars fill a //@sceneDuration — a multiple of 30 BPM in a
 *                          narrated video), beat k at k · 60 / tempo, bar lines every four beats from 0, and its metrical
 *                          accents as onsets: every chord change (pad + sub, strength 1) and beats 2–4 of every bar that has
 *                          an arpeggio (0.5 — the arpeggio's dice may still skip the note there).          source 'score'
 *   //@music file= with //@beats <name>.beats.json   the measured grid that build.py embeds (window.__BEATS__): a steady
 *                          track keeps its fitted line (offset + n · 60 / tempo over the span the tracker heard), any other
 *                          keeps the tracked beats as listed; onsets and sections as measured. A track shorter than the video
 *                          loops the way audio.js loops it — the whole file again, from its first sample.   source 'manifest'
 *   //@music file= with //@beats tempo=128 offset=0.05 meter=4   a grid the author declares (no analysis): the line from
 *                          `offset`, looped with the track (build.py measures its length).                    source 'meta'
 *   //@music file= without //@beats   no grid: '@beat' fails the build and S.pulse fails the frame, each with the command
 *                          that makes one (`reely beats <scene file>`).
 *
 *   Reel.beats.grid           { source, tempo, beat, bar, meter, offset, beats, downbeats, halves, onsets, sections, loop, … }
 *                             (null without a grid). Times are global seconds.
 *   Reel.beats.at(T)          { index, beat (= index), bar, beatInBar (1…meter), phase (0…1 in the beat), barPhase, pulse, onset }
 *   Reel.beats.pulse(T, o)    1 on the beat, decaying exponentially: o = { sub: 'beat' | 'bar' | 'half' | 'onset', decay (s,
 *                             default a quarter of the unit), attack (s before the event it rises over, default 0) }
 *   Reel.beats.next(T, unit) · .prev(T, unit) · .nearest(T, unit) · .snap(T, unit) · .count(a, b, unit)   unit 'beat' | 'bar' | 'half'
 *   Reel.beats.drive(value, T, spec)   value scaled by the pulse: spec 0.06 → value × (1 + 0.06 · pulse); { amount, mode: 'add',
 *                             sub, decay, attack } — call it (or S.drive(value, spec)) from draw code, or declare
 *                             `pulse: 0.06` on a block, a track or the camera (modules/motion.js checks it)
 *   On a scene: S.pulse · S.beatPhase · S.barPhase · S.grid · S.drive(value, spec)   (S.beat stays the director's beat)
 *   `Reel.beats[i]` is still the director's beat of scene i: at boot the engine sets Reel.beats to that array and this module
 *   puts its functions on it.
 *
 * Anchors (scene-local; at video level the same heads count over the whole video: '@beat#12', '@bar#4'):
 *   '@beat' '@beat#3'    the first / third beat at or after the scene's start      '@beat:2#1'  the first beat 2 of a bar
 *   '@bar#2' '@half#5'   the second bar line · the fifth half-beat                 '@bar#2.end' when that bar ends
 *   '@onset#2'           the second onset in the scene (score: composed accent)    '@onset:0.8' the first one at least 0.8 strong
 *   '@drop' '@section#2' a music file's sections ('@section:break' by label)       '@beat~@word' the beat nearest to the word
 *   '@section:start'     where the music starts: in every grid (a looping track: each pass), sections or not
 * with ± seconds as everywhere. An anchor past the end of its scene fails the build and says how many there are.
 */
(function (root) {
  'use strict';
  const R = root.Reel;
  const EPS = 1e-6,
    FRAME = 1 / 24,
    UNITS = ['beat', 'bar', 'half'],
    SUBS = ['beat', 'bar', 'half', 'onset'],
    LABELS = ['start', 'drop', 'break', 'change', 'end', 'intro', 'build', 'landing'], // what tools/beats.py labels a section (and a score's form: modules/musicform.js)
    quote = v => JSON.stringify(v),
    num = v => typeof v === 'number' && isFinite(v),
    r6 = v => Math.round(v * 1e6) / 1e6;

  // ── what the grid is made from ───────────────────────────────────────────
  // The page's //@ keys: the browser has them as __VIDEO_META__; the build's node probe sizes the engine from the format alone
  // and hands the page's keys over as __PAGE_META__ (blocks resolve their anchors before any extension's validate runs).
  const metaOf = () => root.__PAGE_META__ || root.__VIDEO_META__ || {};
  const st = { grid: undefined, key: null, used: new Set(), warned: new Set(), reads: undefined, readsOf: null };
  // what in a video's data or code reads the grid (the serialised video, functions by their source): a beat head ('@beat#3',
  // not the quoted word '@"beat"'), a pulse reader, a track cycle counted in beats, a `pulse:` key — for record.py's scene cache
  const READS = /@(?:beat|bar|half|onset|drop|section)(?!\w)|\bS\.(?:pulse|beatPhase|barPhase|drive|grid)\b|\bReel\.beats\.(?!length\b)\w+|"beats":\s*[\d.]|"pulse":/;
  const same = (a, b) => a && b && a.length === b.length && a.every((x, k) => x === b[k]);

  /**
   * The generative score's tempo, read from the composer itself (Reel.audio.grid: after Reel.audio.init the tempo it is
   * playing, before it the same rule on the page's //@ keys): { tempo, authored, lock, mood }. lock=on rounds the tempo so a
   * whole number of bars (1–6) fills a //@sceneDuration (8 s when the scenes have lengths of their own — a multiple of
   * 30 BPM; a genre then keeps its own tempo). `o` overrides what the rule reads: meta, video, style, sceneDuration, and lock (false: what `reely narrate
   * --grid` asks for). Without audio.js in the bundle there is no score: tempo NaN.
   */
  function scoreTempo(o = {}) {
    const A = R.audio;
    if (!A || typeof A.grid !== 'function') return { tempo: NaN, authored: NaN, lock: o.lock !== false, mood: null };
    const own = !Object.keys(o).length,
      meta = o.meta || metaOf(),
      g = own
        ? A.grid()
        : A.grid({ meta, video: o.video || R._video || {}, style: o.style !== undefined ? o.style : (R.styles || {})[meta.style], lock: o.lock, sceneDuration: o.sceneDuration || R.SCENE_DUR });
    return { tempo: g.tempo, authored: g.authored, lock: g.lock, mood: g.mood };
  }

  /** A grid of evenly spaced beats from `offset` (a downbeat), restricted to [lo, hi): { beats, downbeats } in one pass. */
  function line(offset, period, meter, lo, hi) {
    const beats = [],
      downbeats = [],
      k0 = Math.ceil((lo - offset) / period - EPS),
      k1 = Math.ceil((hi - offset) / period - EPS) - 1;
    for (let k = k0; k <= k1; k++) {
      const t = r6(offset + k * period);
      if (t < lo - EPS || t >= hi - EPS) continue;
      beats.push(t);
      if ((((k % meter) + meter) % meter) === 0) downbeats.push(t);
    }
    return { beats, downbeats };
  }

  /** The grid of the generative score (audio.js compose(): pads and subs on every bar line, arpeggios on the beats). */
  function fromScore(D) {
    const s = scoreTempo(),
      meta = metaOf(),
      video = R._video || {},
      mm = meta.music || {},
      vm = video.music || {};
    if (!(s.tempo > 0)) return { none: `the score's tempo cannot be read (mood ${quote(s.mood)})` };
    const beat = 60 / s.tempo,
      bar = beat * 4,
      horizon = D + bar, // one bar past the end: a phase near the last frame still has a next beat
      g = line(0, beat, 4, 0, horizon),
      onsets = [],
      bars = Math.max(1, Math.round(D / bar)), // compose()'s own count
      starts = R.SCENE_STARTS,
      scenes = R.SCENES;
    for (let b = 0; b < bars; b++) {
      const t = b * bar;
      if (t >= D) break;
      onsets.push([r6(t), 1]); // a chord change: pad + sub
      let i = 0; // the scene the bar starts in, by audio.js's rule (an epsilon of 1e-6)
      while (i < scenes - 1 && t + 1e-6 >= starts[i + 1]) i++;
      const ov = (vm.scenes && vm.scenes[i]) || {};
      if ((ov.arp || mm.arp || 'on') === 'off' || b === bars - 1) continue; // no arpeggio in this bar (and never in the last)
      for (let j = 1; j < 4; j++) if (t + j * beat < D) onsets.push([r6(t + j * beat), 0.5]); // its accented steps
    }
    return finish({ source: 'score', tempo: s.tempo, authoredTempo: s.authored, lock: s.lock, beat, meter: 4, offset: 0, steady: true, beats: g.beats, downbeats: g.downbeats, onsets, sections: [], loop: null, track: null }, D);
  }

  /** The grid of a music file: a measured manifest (reely-beats/1) or a declared line (//@beats tempo=…), looped like audio.js loops the file. */
  function fromData(data, D) {
    const meter = Math.max(1, data.meter | 0 || 4),
      P = +data.duration > 0 ? +data.duration : 0, // the track's length: the loop period
      loops = P > 0 && P < D - EPS ? Math.ceil(D / P) + 1 : 1, // audio.js loops a buffer shorter than the video; one pass more for the horizon
      one = { beats: [], downbeats: [], onsets: [], sections: [] };
    let tempo = +data.tempo || null,
      offset = +data.offset || 0,
      steady = !!data.steady;
    if (data.source === 'meta') {
      Object.assign(one, line(offset, 60 / tempo, meter, 0, P || D + (240 / tempo) * 2));
      steady = true;
    } else {
      const tracked = (data.beats || []).filter(num);
      if (steady && tempo > 0 && tracked.length) {
        const p = 60 / tempo;
        Object.assign(one, line(offset, p, meter, Math.max(0, tracked[0] - p / 2), Math.min(P || Infinity, tracked[tracked.length - 1] + p / 2)));
      } else {
        one.beats = tracked.slice();
        one.downbeats = (data.downbeats || []).filter(num);
      }
      one.onsets = (data.onsets || []).filter(o => Array.isArray(o) && num(o[0])).map(o => [+o[0], num(o[1]) ? +o[1] : 1]);
      one.sections = (data.sections || []).filter(s => s && num(s.t)).map(s => ({ t: +s.t, label: String(s.label || 'change') }));
    }
    const horizon = Math.max(D, 0) + (60 / (tempo || 120)) * meter * 2,
      out = { beats: [], downbeats: [], onsets: [], sections: [] };
    for (let k = 0; k < loops; k++) {
      const shift = k * P;
      if (k && shift >= horizon) break;
      for (const t of one.beats) if (t + shift < horizon) out.beats.push(r6(t + shift));
      for (const t of one.downbeats) if (t + shift < horizon) out.downbeats.push(r6(t + shift));
      for (const o of one.onsets) if (o[0] + shift < horizon) out.onsets.push([r6(o[0] + shift), o[1]]);
      for (const s of one.sections) if (s.t + shift < horizon) out.sections.push({ t: r6(s.t + shift), label: s.label, loop: k });
    }
    // a track without a pulse (tools/beats.py: steady false, no beats) still has its hits: '@onset' works, the beat does not
    if (!one.beats.length) return { none: 'pulseless', audio: data.audio || null, why: data.why || 'no clear pulse', onsets: out.onsets, onsetT: out.onsets.map(o => o[0]) };
    if (!tempo) tempo = 60 / median(one.beats);
    return finish({ source: data.source === 'meta' ? 'meta' : 'manifest', tempo, beat: 60 / tempo, meter, offset, steady, beats: out.beats, downbeats: out.downbeats, onsets: out.onsets, sections: out.sections, loop: loops > 1 ? { period: P, passes: Math.ceil(D / P) } : null, track: { audio: data.audio || null, duration: P || null } }, D);
  }
  function median(list) {
    const d = [];
    for (let k = 1; k < list.length; k++) d.push(list[k] - list[k - 1]);
    d.sort((a, b) => a - b);
    return d.length ? d[d.length >> 1] : 0.5;
  }

  /** The derived lists every lookup uses: half-beats, and each beat's bar and place in it. */
  function finish(g, D) {
    g.bar = g.beat * g.meter;
    g.duration = D;
    g.halves = [];
    for (let k = 0; k < g.beats.length; k++) {
      g.halves.push(g.beats[k]);
      const next = g.beats[k + 1];
      if (next !== undefined && next - g.beats[k] < 1.5 * g.beat) g.halves.push(r6((g.beats[k] + next) / 2));
    }
    // a beat's bar: how many downbeats are at or before it, minus one (-1: a pickup before the first bar line)
    g.barOf = new Int32Array(g.beats.length);
    g.inBar = new Int32Array(g.beats.length);
    let d = -1,
      since = 0;
    const first = g.downbeats.length ? g.beats.findIndex(t => t >= g.downbeats[0] - 0.02) : -1;
    for (let k = 0; k < g.beats.length; k++) {
      while (d + 1 < g.downbeats.length && g.downbeats[d + 1] <= g.beats[k] + 0.02) {
        d++;
        since = 0;
      }
      g.barOf[k] = d;
      g.inBar[k] = d < 0 ? ((((g.meter - (first - k)) % g.meter) + g.meter) % g.meter) + 1 : (since % g.meter) + 1;
      since++;
    }
    g.onsetT = g.onsets.map(o => o[0]);
    return g;
  }

  /**
   * The video's grid (built once), or { none: why } when there is none. Every frame asks (S.pulse): the check is a
   * comparison of what the grid was built from, by identity — no string, no allocation.
   */
  function resolve() {
    if (!R._video) return build(); // the scene file has not run yet: nothing to cache
    const meta = metaOf(),
      k = st.key;
    if (st.grid !== undefined && k && k[0] === meta && k[1] === root.__BEATS__ && k[2] === R.DURATION && k[3] === R._video) return st.grid;
    const key = [meta, root.__BEATS__, R.DURATION, R._video];
    if (!same(key, k) || st.grid === undefined) {
      st.key = key;
      st.grid = build();
    }
    return st.grid;
  }
  function build() {
    const meta = metaOf(),
      music = meta.music || {},
      data = root.__BEATS__,
      D = R.DURATION;
    if (data && typeof data === 'object') return fromData(data, D);
    if (music.file) return { none: 'file', file: music.file };
    return fromScore(D);
  }
  /** Where the author fixes a missing grid: one sentence, with the command. */
  function missing(g) {
    const meta = metaOf(),
      scene = root.__SCENE_FILE__ || 'videos/<name>.scene.js',
      stem = String(scene).replace(/^.*[\\/]/, '').replace(/\.scene\.js$|\.js$/, '');
    if (g.none === 'file')
      return `needs the beat grid of the music file: //@music file=${g.file} has no //@beats manifest — run \`reely beats ${scene}\` (it measures the track and writes ${stem}.beats.json), then add //@beats ${stem}.beats.json to the meta block (or write the grid yourself: //@beats tempo=<bpm> offset=<s of the first downbeat>)`;
    if (g.none === 'pulseless')
      return `needs a beat, and ${g.audio || 'the music file'} has none: \`reely beats\` found no steady pulse in it (${g.why}) — time the moment on its hits ('@onset#N', '@onset:0.8'), or declare the grid yourself: //@beats tempo=<bpm> offset=<s of the first downbeat>`;
    if (meta.beats && !root.__BEATS__) return `needs the beat grid that //@beats ${meta.beats} names, and this page has none — build it with build.py, which embeds the manifest`;
    return `has no beat grid: ${g.none}`;
  }
  /** The grid, or a clear error for `what` (an API call or S.pulse) when the video has none. */
  function need(what) {
    const g = resolve();
    if (g.none) throw new Error(`${what}: this video ${missing(g)}`);
    return g;
  }

  // ── lookups (all pure; binary searches, nothing allocated) ───────────────
  /** The index of the last entry of a sorted list at or before T (−1 when T is before the first). */
  function idx(list, T) {
    let lo = 0,
      hi = list.length - 1,
      k = -1;
    while (lo <= hi) {
      const m = (lo + hi) >> 1;
      if (list[m] <= T + EPS) {
        k = m;
        lo = m + 1;
      } else hi = m - 1;
    }
    return k;
  }
  function listOf(g, unit, who) {
    if (unit == null || unit === 'beat') return g.beats;
    if (unit === 'bar') return g.downbeats;
    if (unit === 'half') return g.halves;
    if (unit === 'onset') return g.onsetT;
    throw new Error(`${who}: the unit ${quote(unit)} is not one of ${UNITS.map(u => `'${u}'`).join(', ')}${who === 'Reel.beats.pulse' ? ", 'onset'" : ''}`);
  }
  const span = (g, unit) => (unit === 'bar' ? g.bar : unit === 'half' ? g.beat / 2 : g.beat);
  /** Where T sits between two entries of a list: 0 on an entry, rising to 1 at the next (beyond the ends: the nominal period). */
  function phaseIn(list, T, period) {
    const k = idx(list, T);
    if (k < 0 || k === list.length - 1) {
      const ref = k < 0 ? list[0] : list[k],
        x = (T - ref) / period;
      return x - Math.floor(x);
    }
    return Math.min(1, Math.max(0, (T - list[k]) / (list[k + 1] - list[k])));
  }
  const timeOfT = (T, who) => {
    if (num(T)) return T;
    if (typeof T === 'string') return R.timeAt(T);
    throw new Error(`${who}: T must be seconds on the video's timeline (S.T inside draw) — got ${quote(T)}`);
  };

  /** 1 on the event, decaying: exp(−dt / decay). With `attack`, it also rises over that many seconds into the next event. */
  function pulseAt(g, T, o) {
    const sub = (o && o.sub) || 'beat';
    if (!SUBS.includes(sub)) throw new Error(`Reel.beats.pulse: sub ${quote(sub)} is not one of ${SUBS.map(u => `'${u}'`).join(', ')}`);
    const list = listOf(g, sub, 'Reel.beats.pulse'),
      decay = o && o.decay != null ? +o.decay : span(g, sub === 'onset' ? 'beat' : sub) / 4,
      attack = o && o.attack ? +o.attack : 0,
      k = idx(list, T),
      onset = sub === 'onset'; // an onset's pulse is as high as it is strong
    if (!(decay > 0)) throw new Error(`Reel.beats.pulse: decay must be seconds above 0 — got ${quote(o.decay)}`);
    let v = k >= 0 ? Math.exp(-(T - list[k]) / decay) * (onset ? g.onsets[k][1] : 1) : 0;
    if (attack > 0 && k + 1 < list.length) {
      const x = 1 - (list[k + 1] - T) / attack;
      if (x > 0) v = Math.max(v, x * x * (3 - 2 * x) * (onset ? g.onsets[k + 1][1] : 1));
    }
    return v;
  }

  // ── the public API ───────────────────────────────────────────────────────
  const api = {
    /** True when the video has a beat grid. */
    has: () => !resolve().none,
    /** Where global time T sits on the grid. One small object per call: read what you need from it once per frame. */
    at(T) {
      const g = need('Reel.beats.at');
      T = timeOfT(T, 'Reel.beats.at');
      const k = idx(g.beats, T),
        phase = phaseIn(g.beats, T, g.beat),
        j = idx(g.onsetT, T);
      return {
        index: k,
        beat: k,
        bar: k >= 0 ? g.barOf[k] : -1,
        beatInBar: k >= 0 ? g.inBar[k] : 0,
        phase,
        barPhase: g.downbeats.length ? phaseIn(g.downbeats, T, g.bar) : phase,
        pulse: pulseAt(g, T, null),
        onset: j >= 0 ? g.onsets[j][1] * Math.exp(-(T - g.onsetT[j]) / (g.beat / 4)) : 0,
      };
    },
    pulse: (T, o) => pulseAt(need('Reel.beats.pulse'), timeOfT(T, 'Reel.beats.pulse'), o),
    /** The first grid time after T (strictly), or null. */
    next(T, unit) {
      const g = need('Reel.beats.next'),
        list = listOf(g, unit, 'Reel.beats.next'),
        k = idx(list, timeOfT(T, 'Reel.beats.next'));
      return k + 1 < list.length ? list[k + 1] : null;
    },
    /** The last grid time at or before T, or null. */
    prev(T, unit) {
      const g = need('Reel.beats.prev'),
        list = listOf(g, unit, 'Reel.beats.prev'),
        k = idx(list, timeOfT(T, 'Reel.beats.prev'));
      return k >= 0 ? list[k] : null;
    },
    /** The grid time nearest to T (a tie keeps the earlier), or null on an empty grid. */
    nearest(T, unit) {
      const g = need('Reel.beats.nearest'),
        list = listOf(g, unit, 'Reel.beats.nearest');
      T = timeOfT(T, 'Reel.beats.nearest');
      const k = idx(list, T),
        a = k >= 0 ? list[k] : null,
        b = k + 1 < list.length ? list[k + 1] : null;
      return a == null ? b : b == null ? a : T - a <= b - T ? a : b;
    },
    /** T moved onto the grid ('beat' | 'bar' | 'half'): the nearest grid time; T itself when the grid has none. */
    snap(T, unit = 'beat') {
      const v = api.nearest(T, unit);
      return v == null ? timeOfT(T, 'Reel.beats.snap') : v;
    },
    /** How many grid times lie in [a, b). */
    count(a, b, unit) {
      const g = need('Reel.beats.count'),
        list = listOf(g, unit, 'Reel.beats.count');
      a = timeOfT(a, 'Reel.beats.count');
      b = timeOfT(b, 'Reel.beats.count');
      return b <= a ? 0 : idx(list, b - 2 * EPS) - idx(list, a - 2 * EPS);
    },
    /**
     * A value driven by the pulse: drive(value, T, 0.06) = value × (1 + 0.06 · pulse). Call it from draw code (on a scene:
     * S.drive(value, spec), which passes S.T). spec: a number (the amount), or { amount (default 0.05), mode: 'scale'
     * (default) | 'add', sub, decay, attack }. null, false or 0 return the value as it is. A declarative `pulse: 0.06` key
     * on a block, a track or the camera reads it too.
     */
    drive(value, T, spec) {
      if (spec == null || spec === false || spec === 0) return value;
      const o = num(spec) ? null : spec; // a bare amount: the beat's default pulse (nothing allocated per frame)
      if (!num(spec) && (!o || typeof o !== 'object' || (o.amount != null && !num(o.amount)) || (o.mode != null && o.mode !== 'scale' && o.mode !== 'add')))
        throw new Error(`Reel.beats.drive: the pulse spec ${quote(spec)} must be an amount (0.06: 6 % on every beat) or { amount, mode: 'scale' | 'add', sub: 'beat' | 'bar' | 'half' | 'onset', decay, attack }`);
      const p = pulseAt(need('Reel.beats.drive'), timeOfT(T, 'Reel.beats.drive'), o),
        k = o ? (o.amount == null ? 0.05 : o.amount) : spec;
      return o && o.mode === 'add' ? value + k * p : value * (1 + k * p);
    },
    /** The composer's tempo rule, for the tools (`reely narrate --grid`): see scoreTempo above. */
    scoreTempo,
    /** For the build: what the video does with its grid — the warnings it earns, the cuts off the bar grid. */
    report,
    /** Forget the grid (tests swap __BEATS__ / meta in one context). */
    reset() {
      st.grid = undefined;
      st.key = null;
      st.used.clear();
      st.warned.clear();
      st.reads = undefined;
      st.readsOf = null;
    },
    UNITS,
    LABELS,
  };
  Object.defineProperty(api, 'grid', { enumerable: true, get: () => (resolve().none ? null : resolve()) });

  /** The build's view: { source, tempo, …, uses, offGrid: [{ scene, t, off, to }], warnings, beats, downbeats } — JSON. */
  function report(unit = 'bar') {
    const g = resolve(),
      meta = metaOf(),
      loop = meta.loop === 'on',
      out = { uses: [...st.used].sort(), loop, warnings: [...st.warned], starts: R.SCENE_STARTS.slice(), durs: R.SCENE_DURS.slice(), duration: R.DURATION };
    if (g.none) return Object.assign(out, { none: missing(g) });
    const list = listOf(g, unit, 'report'),
      cuts = [];
    for (let i = 1; i < R.SCENES; i++) cuts.push({ scene: i + 1, t: R.SCENE_STARTS[i] });
    if (loop) cuts.push({ scene: 'wrap', t: R.DURATION }); // a loop's last frame runs into its first: the wrap is a cut too
    out.offGrid = [];
    for (const c of cuts) {
      const k = idx(list, c.t),
        // the wrap: the list stops before D, but the line just past it (a measured grid's downbeat a few ms after a whole
        // number of bars) is the one it lands on — extend the grid one step past its last line
        n = list.length,
        past = c.scene === 'wrap' && n >= 2 ? 2 * list[n - 1] - list[n - 2] : null,
        to = [list[k], list[k + 1], past].filter(num).sort((a, b) => Math.abs(a - c.t) - Math.abs(b - c.t))[0];
      if (to == null || Math.abs(to - c.t) > FRAME + EPS) out.offGrid.push({ scene: c.scene, t: r6(c.t), off: to == null ? null : r6(c.t - to), to: to == null ? null : to });
    }
    return Object.assign(out, {
      unit,
      frame: FRAME,
      source: g.source,
      tempo: g.tempo,
      authoredTempo: g.authoredTempo == null ? g.tempo : g.authoredTempo,
      lock: g.lock == null ? null : g.lock,
      beat: g.beat,
      bar: g.bar,
      meter: g.meter,
      offset: g.offset,
      beats: g.beats.filter(t => t <= R.DURATION + g.bar),
      downbeats: g.downbeats.filter(t => t <= R.DURATION + g.bar),
    });
  }

  // ── anchors ──────────────────────────────────────────────────────────────
  /** " — the spoken word "drop" is '@"drop"'" when this scene says the head's word: what an author who meant the word writes. */
  function spoken(name, arg, ctx) {
    if (arg || ctx.i == null || !ctx.words || !ctx.words.some(w => w.key === name)) return '';
    return ` — the spoken word ${quote(name)} is '${String(ctx.spec).replace('@' + name, `@"${name}"`)}'`;
  }
  /** The events a head counts in scene i (or the video, i null): global times, sorted. Cached per grid. */
  function events(g, name, arg, ctx) {
    const where = ctx.i == null ? '' : `scene ${ctx.i + 1}: `,
      lo = ctx.i == null ? 0 : ctx.STARTS[ctx.i],
      hi = ctx.i == null ? ctx.DURATION : ctx.STARTS[ctx.i] + ctx.DURS[ctx.i],
      key = `${name}|${arg}|${ctx.i}`;
    g.cache = g.cache || new Map();
    let got = g.cache.get(key);
    if (got) return got;
    let list;
    if (name === 'beat') {
      if (arg) {
        const n = +arg;
        if (!(Number.isInteger(n) && n >= 1 && n <= g.meter))
          throw new Error(`${where}cannot read the anchor ${quote(ctx.spec)} — '@beat:N' names a beat of the bar, 1–${g.meter} (this music has ${g.meter} to the bar): '@beat:${Math.min(2, g.meter)}' is every beat ${Math.min(2, g.meter)}`);
        list = g.beats.filter((t, k) => g.inBar[k] === n);
      } else list = g.beats;
    } else if (name === 'bar' || name === 'half') {
      if (arg) throw new Error(`${where}cannot read the anchor ${quote(ctx.spec)} — '@${name}' takes no ':${arg}' (it counts every ${name === 'bar' ? 'bar line' : 'half-beat'}: '@${name}#2')`);
      list = name === 'bar' ? g.downbeats : g.halves;
    } else if (name === 'onset') {
      const min = arg === '' ? 0 : +arg;
      if (!(num(min) && min >= 0 && min <= 1)) throw new Error(`${where}cannot read the anchor ${quote(ctx.spec)} — '@onset:S' keeps the onsets at least S strong, 0…1: '@onset:0.8'`);
      list = g.onsets.filter(o => o[1] >= min - EPS).map(o => o[0]);
    } else {
      // sections: '@drop' (label drop), '@section' (any boundary but the file's start / end), '@section:break'; the music's
      // start is a section of every grid: '@section:start' (each pass of a looping track)
      const label = name === 'drop' ? 'drop' : arg;
      if (name === 'drop' && arg) throw new Error(`${where}cannot read the anchor ${quote(ctx.spec)} — '@drop' takes no ':${arg}' — '@section:${arg}' picks sections by label`);
      if (label && !LABELS.includes(label)) throw new Error(`${where}cannot read the anchor ${quote(ctx.spec)} — no section label ${quote(label)}: the labels are ${LABELS.join(', ')}`);
      const all = sectionsOf(g),
        inner = s => s.label !== 'start' && s.label !== 'end';
      list = all.filter(s => (label ? s.label === label : inner(s))).map(s => s.t);
      if (label !== 'start' && !list.length && !all.some(inner))
        throw new Error(
          `${where}the anchor ${quote(ctx.spec)} needs sections, and ${g.source === 'score' ? "the generative score has none without a form (its sections are the scenes: '@start'; `music: { form: 'auto' }` gives it an intro, a build, a drop and a landing)" : `${(g.track && g.track.audio) || 'this beat grid'} lists none (tools/beats.py found no drop, break or change in it; its start is '@section:start')`} — time the moment with '@bar#N' instead${spoken(name, arg, ctx)}`,
        );
    }
    got = list.filter(t => t >= lo - EPS && t < hi - EPS);
    g.cache.set(key, got);
    return got;
  }
  /**
   * The grid's sections, with the music's start among them: a grid that lists no 'start' (the score, a declared grid, a
   * hand-written manifest) starts at 0, and a looping track again at every pass. Cached per grid.
   */
  function sectionsOf(g) {
    g.cache = g.cache || new Map();
    let all = g.cache.get('sections');
    if (all) return all;
    all = g.sections;
    // the generative score with a form (modules/musicform.js): its sections — '@drop', '@section:build'
    if (g.source === 'score' && R.musicform && R.ext && R.ext('musicform')) all = all.concat(R.musicform.sections());
    if (!all.some(s => s.label === 'start')) {
      const P = g.loop && g.loop.period > 0 ? g.loop.period : 0,
        starts = [{ t: 0, label: 'start', loop: 0 }];
      if (P) for (let k = 1; k * P < R.DURATION - EPS; k++) starts.push({ t: r6(k * P), label: 'start', loop: k });
      all = starts.concat(all).sort((a, b) => a.t - b.t);
    }
    g.cache.set('sections', all);
    return all;
  }
  /** When a grid event ends: the next one of its kind (a bar's next bar line), for '.end'. */
  function endOf(g, name, t, ctx) {
    const where = ctx.i == null ? '' : `scene ${ctx.i + 1}: `;
    if (name === 'onset') throw new Error(`${where}cannot read the anchor ${quote(ctx.spec)} — an onset is an instant and has no '.end': write '${ctx.spec.replace(/\.end/, '')}'`);
    if (name === 'drop' || name === 'section') {
      const all = sectionsOf(g),
        k = idx(
          all.map(s => s.t),
          t,
        );
      return k + 1 < all.length ? all[k + 1].t : ctx.DURATION;
    }
    const list = name === 'bar' ? g.downbeats : name === 'half' ? g.halves : g.beats,
      k = idx(list, t);
    return k + 1 < list.length ? list[k + 1] : t + span(g, name === 'beat' ? 'beat' : name);
  }
  /** One anchor head: its n-th event in the scene (scene-local) or the video (global). */
  function head(name) {
    const fn = (arg, ctx) => {
      st.used.add(name);
      const g = resolve(),
        where = ctx.i == null ? '' : `scene ${ctx.i + 1}: `;
      if (g.none && !(name === 'onset' && g.onsets)) throw new Error(`${where}the anchor ${quote(ctx.spec)} ${missing(g)}${spoken(name, arg, ctx)}`);
      if (ctx.i != null && ctx.words && ctx.words.some(w => w.key === name))
        st.warned.add(`scene ${ctx.i + 1}: '@${name}' is the music's ${name === 'drop' || name === 'section' ? name : name + ' grid'}, and this scene also says "${name}" — '@"${name}"' is the spoken word`);
      const list = events(g, name, arg, ctx),
        t = list[(ctx.nth || 1) - 1];
      if (t === undefined) return undefined; // the engine says how many there are
      const v = ctx.end ? endOf(g, name, t, ctx) : t;
      return ctx.i == null ? v : v - ctx.STARTS[ctx.i];
    };
    /** '@beat~@word': the event of this scene (or the video) nearest to T — scene-local T in a scene. */
    fn.near = (T, arg, ctx) => {
      st.used.add(name);
      const g = resolve(),
        where = ctx.i == null ? '' : `scene ${ctx.i + 1}: `;
      if (g.none && !(name === 'onset' && g.onsets)) throw new Error(`${where}the anchor ${quote(ctx.spec)} ${missing(g)}`);
      const base = ctx.i == null ? 0 : ctx.STARTS[ctx.i],
        list = events(g, name, arg, ctx),
        k = idx(list, T + base),
        a = list[k],
        b = list[k + 1],
        v = a === undefined ? b : b === undefined ? a : T + base - a <= b - T - base ? a : b;
      return v === undefined ? undefined : v - base;
    };
    return fn;
  }

  // ── the extension ────────────────────────────────────────────────────────
  const def = R.extend({
    id: 'beats',
    order: 25,
    about: "the music's beat grid — Reel.beats.at(T), S.pulse, Reel.beats.drive; '@beat' '@bar' '@half' '@onset' '@drop' '@section' anchors",
    keys: { scene: [], video: [], meta: ['music', 'beats', 'loop'] },
    anchors: { beat: head('beat'), bar: head('bar'), half: head('half'), onset: head('onset'), drop: head('drop'), section: head('section') },
    /** The engine has just made Reel.beats the director's per-scene array: the grid's functions join it (array-indexable as before). */
    boot(env) {
      const arr = env.beats;
      if (!arr || typeof arr !== 'object') return;
      for (const k of Object.keys(api)) if (k !== 'grid') Object.defineProperty(arr, k, { value: api[k], configurable: true, writable: true, enumerable: false });
      Object.defineProperty(arr, 'grid', { get: () => api.grid, configurable: true, enumerable: false });
    },
    /**
     * What record.py's scene cache must know beyond the scene's own definition: '' for a video that never reads the grid (its
     * fingerprints stay as they were), else the grid itself — a new //@beats manifest or a new //@music tempo moves '@beat#3'
     * and S.pulse while the scene's text stays the same. A video reads the grid when its data or code names a beat head, a
     * pulse reader or a track cycle in beats; then every scene depends on it (video-level times and tracks cross the cuts).
     */
    fingerprint() {
      const v = R._video;
      if (!v) return '';
      if (st.reads === undefined || st.readsOf !== v) {
        const text = JSON.stringify(v, (k, x) => (typeof x === 'function' ? String(x) : x)) || '';
        st.readsOf = v;
        st.reads = READS.test(text);
      }
      if (!st.reads) return '';
      const g = resolve();
      if (g.none) return JSON.stringify(['beats', g.none, g.file || g.audio || null]);
      let h = 2166136261; // FNV-1a over every time of the grid, to the microsecond
      const mix = x => {
        let v32 = Math.round(x * 1e6) | 0;
        for (let b = 0; b < 4; b++, v32 >>>= 8) h = Math.imul(h ^ (v32 & 255), 16777619);
      };
      for (const list of [g.beats, g.downbeats, g.onsetT]) {
        mix(list.length);
        for (const t of list) mix(t);
      }
      for (const o of g.onsets) mix(o[1]);
      let secs = g.sections;
      if (g.source === 'score' && R.musicform && R.musicform.wants(v))
        try {
          secs = sectionsOf(g); // the form's sections move '@drop' as much as the tempo does
        } catch (e) {
          secs = g.sections;
        }
      for (const s of secs) mix(s.t);
      return JSON.stringify(['beats', g.source, g.tempo, g.meter, g.offset, (h >>> 0).toString(16), secs.map(s => s.label).join(',')]);
    },
    /** S.pulse · S.beatPhase · S.barPhase · S.grid · S.drive(value, spec) — at the scene's global time S.T. */
    scene(S) {
      const prop = (k, get) => {
        if (!(k in S)) Object.defineProperty(S, k, { get, configurable: true, enumerable: false });
      };
      const where = `scene ${S.i + 1}: S.`,
        lp = where + 'pulse', // the labels for the messages are made once per scene, never per frame
        lb = where + 'beatPhase',
        lr = where + 'barPhase';
      prop('pulse', () => pulseAt(need(lp), S.T, null));
      prop('beatPhase', () => {
        const g = need(lb);
        return phaseIn(g.beats, S.T, g.beat);
      });
      prop('barPhase', () => {
        const g = need(lr);
        return phaseIn(g.downbeats.length ? g.downbeats : g.beats, S.T, g.downbeats.length ? g.bar : g.beat);
      });
      prop('grid', () => api.grid);
      if (!('drive' in S)) S.drive = (value, spec) => api.drive(value, S.T, spec);
    },
    /**
     * Build time: a grid that cannot be made at all is one problem here, for a video whose anchors ask for it; a missing or
     * pulseless grid is said where it is used (the anchors, S.pulse), so a video that never asks for the beat builds as it
     * always did.
     */
    validate(video) {
      const g = resolve(),
        out = st.used.size && g.none && !['file', 'pulseless'].includes(g.none) ? [`the beat grid: this video ${missing(g)}`] : [];
      // a track's cycle counted in beats (modules/tracks.js reads Reel.beats.at every frame): without a grid every frame would throw
      if (g.none && video && Array.isArray(video.tracks))
        video.tracks.forEach((tr, k) => {
          const c = tr && tr.cycle;
          if (c && typeof c === 'object')
            for (const p of Object.keys(c))
              if (c[p] && typeof c[p] === 'object' && c[p].beats != null)
                out.push(`tracks[${k}]${tr.id ? ` '${tr.id}'` : ''}.cycle.${p}.beats: this video ${missing(g)} — or write period: <seconds> instead`);
        });
      return out;
    },
  });
  for (const k of Object.keys(api)) if (k !== 'grid' && !(k in def)) def[k] = api[k];
  Object.defineProperty(def, 'grid', { get: () => api.grid, enumerable: false });
  if (!Array.isArray(R.beats)) R.beats = api; // before boot (the build's probe, a test): the API alone; boot hands over the array
})(typeof window !== 'undefined' ? window : globalThis);
