/* modules/timewarp.js — time as material: freeze, ramp, reverse, stutter and rewind; the music and the effects follow at sample level */
/**
 * A frame is asked for at a CLOCK time (the playhead, the narration, the captions). The picture is drawn at a WORLD time.
 * Without this module they are the same number; with it they part:
 *
 *   time: [[clock, world, ease], …]       keys in global times ('3:@word', '3:1.5', '@bar#4', seconds). Between two keys the
 *                                         world runs from one world time to the next (the ease shapes the segment INTO its
 *                                         key; default 'linear'); before the first and after the last it runs at the
 *                                         clock's speed, at the offset that key leaves.
 *     freeze     two keys with the same world time:            [['2:@stop', '2:@stop'], ['2:@stop+0.6', '2:@stop']]
 *     ramp       the world covers less (slow) or more (fast) than the clock: [['3:0', '3:0'], ['3:2', '3:0.8']] = 0.4×
 *     reverse    the world time goes down:                     [['3:2', '3:2'], ['3:3', '3:1']]
 *     catch up   a key that brings the world back to the clock: ['4:0', '4:0', 'outExpo']
 *   { stutter: { at, len, repeats } }     an item of the same list: from clock `at` the world plays [at, at + len) `repeats`
 *                                         times, then runs on in step (the skipped world is skipped: a beat repeat). len in
 *                                         seconds, or 'beat' | 'half' | 'bar' of the beat grid.
 *   scene: { rewind: { at, back, dur, ease } }   a tape rewind: at scene-local `at` the picture runs `back` seconds backwards in
 *                                         `dur` seconds of clock (default 0.6, 'ioSine') under a VHS streak, replays from
 *                                         there, and rejoins the clock at the next cut.
 *
 * WHAT FOLLOWS WHICH CLOCK
 *   world   everything drawn: S.t, S.T, the scene on screen, the transitions, the blocks, the actor, the camera, the tracks,
 *           the texture; the generative score, the sound effects and the beds (rendered in world time, then read through
 *           the warp sample by sample: a freeze is a tape-stop — pitch and speed fall together over TAPE seconds — a ramp
 *           is varispeed, a reverse plays backwards, a stutter loops a grain cut at zero crossings); the tension curve and
 *           the beat grid's S.pulse (they read S.T, so they stay in step with the music you hear, which is warped too).
 *   clock   the narration and the voice bus (never warped), the captions, the outro fade, the duck under the voice, the
 *           master lane; the times written in `time` itself. Beat anchors ('@bar#4') are times on the unwarped score.
 *   A //@loop on video's map must close: the world ends at the offset it starts with.
 *
 * Reel.timewarp: active() · at(clock) → world · holds() → [[from, to]] (freezes: judge counts them as declared holds) ·
 * map() · positions(sr, n) / warp(chs, sr, pos, jumps, o) (the audio side; audio.js) · compile / worldAt / holdsOf /
 * positionsOf / warpChannels (pure, for tests).
 */
(function (root) {
  'use strict';
  const R = root.Reel;
  const quote = v => JSON.stringify(v),
    num = v => typeof v === 'number' && isFinite(v),
    EPS = 1e-9;
  /** Seconds a tape takes to stop (or start): the width of the audio's speed change at a freeze. */
  const TAPE = 0.25;
  const MIN_LEN = 0.03; // a stutter grain shorter than this is a buzz, not a repeat
  const REWIND = { dur: 0.6, ease: 'ioSine' };
  const metaOf = () => root.__PAGE_META__ || R.meta || root.__VIDEO_META__ || {};
  const easeNames = () => Object.keys(R.ease).filter(k => k !== 'spring');
  const easeOf = name => R.ease[name] || (k => k);

  // ── the map (pure in the video and a timing env) ──────────────────────────
  /** Does the video warp its clock at all? */
  const wants = v => !!v && typeof v === 'object' && (v.time != null || (Array.isArray(v.scenes) && v.scenes.some(s => s && typeof s === 'object' && s.rewind != null)));

  /**
   * The video's map, or null without `time` and `rewind`. Throws one line naming the key on anything it cannot read.
   * env = { timeAt, timeOf, STARTS, DURS, DURATION, SCENES, loop, narrated, grid } (grid: { beat, bar } or null).
   * → { keys: [{ c, w, e, off }], overlays: [{ kind, c0, c1, … }], D, loop, identity }
   */
  function compile(video, env) {
    if (!wants(video)) return null;
    const D = env.DURATION,
      keys = [],
      overlays = [];
    const read = (spec, who) => {
      let t;
      try {
        t = env.timeAt(spec);
      } catch (e) {
        throw new Error(`${who}: ${e.message}`);
      }
      if (!num(t) || t < -1e-6 || t > D + 1e-6) throw new Error(`${who} ${quote(spec)} is ${num(t) ? t.toFixed(3) + ' s' : t}, outside the video (0–${+D.toFixed(3)} s)`);
      return Math.min(D, Math.max(0, t));
    };
    const easeOk = (e, who) => {
      if (e != null && !(typeof e === 'string' && R.ease[e] && e !== 'spring')) throw new Error(`${who}: no ease ${quote(e)} — use one of Reel.ease: ${easeNames().join(', ')}`);
    };
    const spec = video.time;
    if (spec != null && (!Array.isArray(spec) || !spec.length))
      throw new Error(`time: a list of keys [[clock time, world time, ease], …] (and { stutter: { at, len, repeats } } items) — got ${quote(spec)}`);
    (spec || []).forEach((row, n) => {
      const at = `time[${n}]`;
      if (Array.isArray(row)) {
        if (row.length < 2 || row.length > 3) throw new Error(`${at}: a key is [clock time, world time] or [clock time, world time, ease] — got ${quote(row)}`);
        const c = read(row[0], `${at}: the clock time`),
          w = read(row[1], `${at}: the world time`);
        easeOk(row[2], at);
        const prev = keys[keys.length - 1];
        if (prev && c <= prev.c + EPS)
          throw new Error(`${at}: the clock time ${quote(row[0])} (${c.toFixed(3)} s) does not come after the key above it (${prev.c.toFixed(3)} s) — clock times only go forward, one key each; a jump back in the picture is a { stutter } or a scene's rewind`);
        keys.push({ c, w, e: row[2] || 'linear', off: w - c, n });
      } else if (row && typeof row === 'object' && row.stutter !== undefined) {
        const odd = Object.keys(row).filter(k => k !== 'stutter');
        if (odd.length) throw new Error(`${at}: a stutter item is { stutter: { at, len, repeats } } — ${quote(odd[0])} belongs inside it, or nowhere`);
        const st = row.stutter;
        if (!st || typeof st !== 'object' || Array.isArray(st)) throw new Error(`${at}.stutter: { at, len, repeats } — got ${quote(st)}`);
        const bad = Object.keys(st).filter(k => !['at', 'len', 'repeats'].includes(k));
        if (bad.length) throw new Error(`${at}.stutter has no key ${quote(bad[0])} — write { at, len, repeats }`);
        if (st.at == null) throw new Error(`${at}.stutter.at: when it starts — a global time such as '3:@word' or '@bar#4'`);
        const c0 = read(st.at, `${at}.stutter.at`),
          len = lenOf(st.len, `${at}.stutter.len`, env),
          reps = st.repeats == null ? 4 : st.repeats;
        if (!(Number.isInteger(reps) && reps >= 2 && reps <= 64)) throw new Error(`${at}.stutter.repeats: how many times the grain plays, a whole number from 2 to 64 — got ${quote(st.repeats)}`);
        const c1 = c0 + len * reps;
        if (c1 > D + 1e-6) throw new Error(`${at}.stutter runs to ${c1.toFixed(3)} s, past the video's end (${+D.toFixed(3)} s) — fewer repeats, a shorter len or an earlier at`);
        overlays.push({ kind: 'stutter', c0, c1, len, repeats: reps, who: `${at}.stutter` });
      } else throw new Error(`${at}: a key [clock time, world time, ease] or { stutter: { at, len, repeats } } — got ${quote(row)}`);
    });
    (Array.isArray(video.scenes) ? video.scenes : []).forEach((sc, i) => {
      if (!sc || typeof sc !== 'object' || sc.rewind == null || i >= env.SCENES) return;
      const r = sc.rewind,
        who = `scene ${i + 1}: rewind`;
      if (typeof r !== 'object' || Array.isArray(r)) throw new Error(`${who}: { at: '@word', back: 1.5, dur: 0.6 } — got ${quote(r)}`);
      const bad = Object.keys(r).filter(k => !['at', 'back', 'dur', 'ease'].includes(k));
      if (bad.length) throw new Error(`${who} has no key ${quote(bad[0])} — write { at, back, dur, ease }`);
      if (r.at == null) throw new Error(`${who}.at: when the tape starts to rewind — a scene-local time such as '@word' or 1.5`);
      let local;
      try {
        local = env.timeOf(i, r.at);
      } catch (e) {
        throw new Error(`${who}.at: ${String(e.message).replace(/^scene \d+: /, '')}`);
      }
      if (!(num(r.back) && r.back > 0)) throw new Error(`${who}.back: how many seconds of picture run backwards, above 0 — got ${quote(r.back)}`);
      const dur = r.dur == null ? REWIND.dur : r.dur;
      if (!(num(dur) && dur >= 0.1)) throw new Error(`${who}.dur: the seconds the rewind takes on the clock, 0.1 or more — got ${quote(r.dur)}`);
      easeOk(r.ease, who);
      if (local - r.back < -1e-6)
        throw new Error(`${who}.back: ${r.back} s reaches before the scene's start (the rewind starts ${local.toFixed(2)} s into it) — at most ${+local.toFixed(2)}, or a later at`);
      const c0 = env.STARTS[i] + local,
        c1 = env.STARTS[i + 1];
      if (c0 + dur > c1 - 1e-6) throw new Error(`${who}: it starts ${local.toFixed(2)} s into the scene and takes ${dur} s, past the scene's end (${+env.DURS[i].toFixed(2)} s) — a shorter dur or an earlier at`);
      overlays.push({ kind: 'rewind', c0, c1, dur, back: r.back, ease: r.ease || REWIND.ease, scene: i, who });
    });
    overlays.sort((a, b) => a.c0 - b.c0);
    for (let k = 1; k < overlays.length; k++)
      if (overlays[k].c0 < overlays[k - 1].c1 - 1e-6)
        throw new Error(`${overlays[k].who} (from ${overlays[k].c0.toFixed(3)} s) overlaps ${overlays[k - 1].who} (${overlays[k - 1].c0.toFixed(3)}–${overlays[k - 1].c1.toFixed(3)} s) — one stutter or rewind at a time`);
    const first = keys[0],
      last = keys[keys.length - 1];
    if (env.loop && keys.length && Math.abs(last.off - first.off) > 1e-6) {
      const d = last.off - first.off;
      throw new Error(
        `time: a //@loop on video's world must close over the loop — after its last key the world runs ${Math.abs(d).toFixed(3)} s ${d < 0 ? 'behind' : 'ahead of'} where it ran before the first, so the wrap would jump: end with a key that puts the world back at ${first.off ? `the clock ${first.off > 0 ? '+' : '−'} ${Math.abs(first.off).toFixed(3)} s` : 'the clock'} (e.g. ['@end', '@end'])`,
      );
    }
    if (!env.loop && env.narrated && keys.length && Math.abs(last.off) > 1e-6 && last.c < D - 1e-6) {
      const d = last.off;
      throw new Error(
        `time: after its last key (${last.c.toFixed(3)} s) the world runs ${Math.abs(d).toFixed(3)} s ${d < 0 ? 'behind' : 'ahead of'} the clock to the end — every picture after it is ${d < 0 ? 'late' : 'early'} against its narration: end with a key that brings the world back (e.g. ['${nextCut(env, last.c)}', '${nextCut(env, last.c)}', 'outExpo']), or put the last key at '@end'`,
      );
    }
    const identity = !overlays.length && keys.every(k => k.off === 0 && k.e === 'linear');
    return { keys, overlays, D, loop: !!env.loop, identity };
  }
  /** The start of the scene after global c, as a spec ('4:0'), or '@end'. */
  function nextCut(env, c) {
    for (let i = 0; i < env.SCENES; i++) if (env.STARTS[i] > c + 1e-6) return `${i + 1}:0`;
    return '@end';
  }
  /** A stutter's grain: seconds, or 'beat' | 'half' | 'bar' of the beat grid. */
  function lenOf(v, who, env) {
    if (num(v)) {
      if (v < MIN_LEN) throw new Error(`${who}: ${v} s is shorter than a grain can be (${MIN_LEN} s) — a longer len, or 'beat' / 'half' / 'bar'`);
      return v;
    }
    if (v === 'beat' || v === 'half' || v === 'bar') {
      const g = env.grid;
      if (!g || !num(g.beat)) throw new Error(`${who}: '${v}' needs the beat grid, and this video has none — give the grain in seconds`);
      return v === 'bar' ? g.bar : v === 'half' ? g.beat / 2 : g.beat;
    }
    throw new Error(`${who}: the grain's length — seconds (0.25) or 'beat' | 'half' | 'bar' — got ${quote(v)}`);
  }

  /** The clock as the overlays reparametrise it: inside a stutter or a rewind, the clock time whose world is shown. */
  function phiAt(map, c) {
    const ov = map.overlays;
    for (let k = 0; k < ov.length; k++) {
      const o = ov[k];
      if (c < o.c0) break;
      if (c >= o.c1) continue;
      if (o.kind === 'stutter') return c - Math.floor((c - o.c0) / o.len + 1e-9) * o.len; // (a % would put 1.2 in the grain before)
      const u = (c - o.c0) / o.dur;
      return u < 1 ? o.c0 - o.back * easeOf(o.ease)(u) : c - o.dur - o.back;
    }
    return c;
  }
  /** The keys' world time at (reparametrised) clock x. Exact where a segment is the clock itself. */
  function baseAt(map, x) {
    const K = map.keys,
      n = K.length;
    if (!n) return x;
    if (x <= K[0].c) return K[0].off === 0 ? x : x + K[0].off;
    if (x >= K[n - 1].c) return K[n - 1].off === 0 ? x : x + K[n - 1].off;
    let k = 1;
    while (k < n - 1 && K[k].c <= x) k++;
    const a = K[k - 1],
      b = K[k];
    if (a.off === 0 && b.off === 0 && b.e === 'linear') return x; // the clock, bit for bit
    const u = (x - a.c) / (b.c - a.c);
    return a.w + (b.w - a.w) * (b.e === 'linear' ? u : easeOf(b.e)(u));
  }
  /** The world time at clock c (not yet wrapped or clamped: the engine does that). */
  const worldAt = (map, c) => baseAt(map, phiAt(map, c));

  /** The clock spans in which the world holds still (freezes of the keys, outside any stutter or rewind): [[from, to]]. */
  function holdsOf(map) {
    if (!map) return [];
    const out = [];
    for (let k = 1; k < map.keys.length; k++) {
      const a = map.keys[k - 1],
        b = map.keys[k];
      if (Math.abs(b.w - a.w) > 1e-9) continue;
      let spans = [[a.c, b.c]];
      for (const o of map.overlays)
        spans = spans.flatMap(([s, e]) => (o.c1 <= s || o.c0 >= e ? [[s, e]] : [[s, Math.min(e, o.c0)], [Math.max(s, o.c1), e]].filter(([x, y]) => y - x > 1e-6)));
      out.push(...spans);
    }
    return out.map(([s, e]) => [+s.toFixed(6), +e.toFixed(6)]);
  }
  /** Warnings: every freeze of the keys that runs over a cut, by scene and time (a decision, but never an accident). */
  function crossings(map, E) {
    const out = [];
    for (const [a, b] of holdsOf(map))
      for (let j = 1; j < E.SCENES; j++) {
        const c = E.STARTS[j];
        if (c > a + 1e-3 && c < b - 1e-3)
          out.push(
            `time: the freeze from ${a.toFixed(2)} s to ${b.toFixed(2)} s runs ${(b - c).toFixed(2)} s over the cut into scene ${j + 1} (at ${c.toFixed(2)} s) — the picture still holds scene ${j} while the clock, the narration and the captions are in scene ${j + 1}. End it by the cut (a key at '${j + 1}:0'), or keep it if the held frame is the point`,
          );
      }
    return out;
  }
  /** The clock times at which the world jumps (a stutter's repeats and its end, a rewind's return to the clock). */
  function jumpsOf(map) {
    const out = [];
    for (const o of map.overlays) {
      if (o.kind === 'stutter') for (let r = 1; r <= o.repeats; r++) out.push(o.c0 + r * o.len);
      else out.push(o.c1);
    }
    return out.filter(c => c < map.D - 1e-9 || map.loop).sort((a, b) => a - b);
  }

  // ── the audio side (pure DSP, bit-exact) ──────────────────────────────────
  /**
   * The world time each clock sample of the bounce reads: { pos: Float64Array(n) (seconds), jumps: [sample index] }.
   * Inside each continuous piece of the map the world time is smoothed by two centred boxes (TAPE / 2 wide each), so
   * the speed of the tape changes over TAPE seconds instead of at once — a freeze is a tape-stop that lands exactly on the
   * frozen instant (a centred mean of a straight line is the line: where the speed is steady the sound is in step with
   * the picture). Between pieces (a stutter's repeat, a rewind's return) the jump stays a jump: warpChannels crosses it.
   * o = { tape } (seconds).
   */
  function positionsOf(map, sr, n, o = {}) {
    const tape = o.tape == null ? TAPE : o.tape,
      H = Math.max(0, Math.round((tape / 4) * sr)),
      loop = map.loop,
      D = map.D,
      pad = loop ? 2 * H + 2 : 0,
      N = n + 2 * pad,
      d = new Float64Array(N), // world − clock: small numbers, so the sums below stay exact enough
      tmp = new Float64Array(N),
      S = new Float64Array(N + 1);
    for (let k = 0; k < N; k++) {
      const c = (k - pad) / sr;
      let w;
      if (loop && (c < 0 || c >= D)) {
        const q = Math.floor(c / D);
        w = worldAt(map, c - q * D) + q * D;
      } else w = worldAt(map, c);
      d[k] = w - c;
    }
    // the jumps, where the samples themselves say so: no tape runs 40 samples' worth in one (a rewind peaks near 4×)
    const cuts = [],
      big = 40 / sr;
    for (let k = 1; k < N; k++) if (Math.abs(d[k] - d[k - 1]) > big) cuts.push(k);
    const bounds = [0, ...cuts, N];
    if (H > 0)
      for (let p = 0; p + 1 < bounds.length; p++) {
        const a = bounds[p],
          b = bounds[p + 1];
        if (b - a < 3) continue;
        box(d, tmp, S, a, b, H);
        box(tmp, d, S, a, b, H);
      }
    const pos = new Float64Array(n);
    for (let k = 0; k < n; k++) pos[k] = d[k + pad] + k / sr;
    const jumps = cuts.map(k => k - pad).filter(k => k >= 1 && k < n);
    return { pos, jumps };
  }
  /** One centred box of half-width H over x[a…b) into y, the window shrinking at the piece's edges (so its ends stay put). */
  function box(x, y, S, a, b, H) {
    const L = b - a;
    S[0] = 0;
    for (let k = 0; k < L; k++) S[k + 1] = S[k] + x[a + k];
    for (let k = 0; k < L; k++) {
      const h = Math.min(H, k, L - 1 - k);
      y[a + k] = (S[k + h + 1] - S[k - h]) / (2 * h + 1);
    }
  }
  /**
   * Read channels through the warp: out[k] = the source at world time pos[k] (4-point Hermite between samples — a
   * varispeed tape: pitch and speed move together). At each jump the old read runs on and the new one runs in, the
   * switch placed within ±3 ms where both are nearest zero and smoothed over 5 ms: a grain cut at zero crossings, no
   * click. o = { loop }: the source is one period of a loop (read round it); otherwise silence outside it.
   * → [Float32Array(n)] per channel.
   */
  function warpChannels(chs, sr, pos, jumps, o = {}) {
    const n = pos.length,
      m = chs[0].length,
      loop = !!o.loop,
      out = chs.map(() => new Float32Array(n));
    const at = (x, i) => (loop ? x[((i % m) + m) % m] : i < 0 || i >= m ? 0 : x[i]);
    const read = (x, f) => {
      const i = Math.floor(f),
        u = f - i,
        y0 = at(x, i - 1),
        y1 = at(x, i),
        y2 = at(x, i + 1),
        y3 = at(x, i + 2);
      return y1 + 0.5 * u * (y2 - y0 + u * (2 * y0 - 5 * y1 + 4 * y2 - y3 + u * (3 * (y1 - y2) + y3 - y0)));
    };
    // a stopped tape is silent, not a held sample (a DC offset): the level follows the speed below STILL× and is 0 at rest
    const STILL = 0.15,
      level = new Float32Array(n);
    for (let k = 0; k < n; k++) {
      const v = Math.abs(((k + 1 < n ? pos[k + 1] : pos[k]) - (k > 0 ? pos[k - 1] : pos[k])) * sr) / (k > 0 && k + 1 < n ? 2 : 1),
        u = Math.min(1, v / STILL);
      level[k] = u * u * (3 - 2 * u);
    }
    for (const j of jumps) {
      // a jump is not a speed: the two samples whose difference spans it take their neighbours' level
      if (j >= 2) level[j - 1] = level[j - 2];
      if (j + 1 < n) level[j] = level[j + 1];
    }
    for (let c = 0; c < chs.length; c++) {
      const x = chs[c],
        y = out[c];
      for (let k = 0; k < n; k++) {
        let f = pos[k] * sr;
        const r = Math.round(f);
        if (Math.abs(f - r) < 1e-7) f = r; // in step with the clock: the source's own sample, exactly
        y[k] = level[k] && read(x, f) * level[k];
      }
    }
    const Z = Math.max(1, Math.round(0.003 * sr)),
      X = Math.max(2, Math.round(0.005 * sr));
    for (const j of jumps) {
      if (j < 2 || j + 2 >= n) continue;
      const rb = (pos[j - 1] - pos[j - 2]) * sr,
        ra = (pos[j + 1] - pos[j]) * sr,
        oldX = k => pos[j - 1] * sr + (k - (j - 1)) * rb,
        newX = k => pos[j] * sr + (k - j) * ra,
        mid = f => {
          let s = 0;
          for (const x of chs) s += read(x, f);
          return s;
        };
      let best = j,
        bv = Infinity;
      for (let s = j - Z; s <= j + Z; s++) {
        const v = Math.abs(mid(oldX(s))) + Math.abs(mid(newX(s)));
        if (v < bv - 1e-12) {
          bv = v;
          best = s;
        }
      }
      const lo = Math.max(1, best - (X >> 1)),
        hi = Math.min(n, lo + X),
        from = Math.min(lo, j),
        to = Math.max(hi, j);
      for (let c = 0; c < chs.length; c++) {
        const x = chs[c],
          y = out[c];
        for (let k = from; k < to; k++) {
          if (k < lo) y[k] = read(x, oldX(k)) * level[k];
          else if (k >= hi) y[k] = read(x, newX(k)) * level[k];
          else {
            const a = 0.5 - 0.5 * Math.cos((Math.PI * (k - lo + 0.5)) / (hi - lo));
            y[k] = ((1 - a) * read(x, oldX(k)) + a * read(x, newX(k))) * level[k];
          }
        }
      }
    }
    return out;
  }

  // ── the player's side ─────────────────────────────────────────────────────
  let MAP = null;
  let MOMENT = null; // the video's rewind moment (momentOf)
  const envOf = (video, e) => ({
    timeAt: e.timeAt || R.timeAt,
    timeOf: e.timeOf || R.timeOf,
    STARTS: e.STARTS || R.SCENE_STARTS,
    DURS: e.DURS || R.SCENE_DURS,
    DURATION: e.DURATION != null ? e.DURATION : R.DURATION,
    SCENES: e.SCENES != null ? e.SCENES : R.SCENES,
    loop: ((e.meta || metaOf()).loop || 'off') === 'on',
    narrated: !!(e.narration || (e.meta || metaOf()).narration),
    grid: R.beats && typeof R.beats.has === 'function' && R.beats.has() ? R.beats.grid : null,
  });
  /**
   * The video's rewind moment — `rewind: '7:@brain'` or `{ at, what }` next to `scenes`: the one beat built to be replayed
   * (SKILL.md 9.5, `reely concepts` names it). It changes nothing on screen; `reely judge` checks that the picture or the
   * sound marks it. → { at (global seconds), spec, what } or null. Throws one line on a bad value.
   */
  function momentOf(video, E) {
    const r = video && video.rewind;
    if (r == null) return null;
    const spec = r && typeof r === 'object' && !Array.isArray(r) ? r : { at: r },
      say = "rewind: the moment built to be rewound — a global time ('7:@brain', '7:1.2', seconds) or { at, what }";
    for (const k of Object.keys(spec)) if (k !== 'at' && k !== 'what') throw new Error(`${say}; no key '${k}'`);
    if (!(typeof spec.at === 'number' || typeof spec.at === 'string')) throw new Error(`${say} — got ${JSON.stringify(r)}`);
    if (spec.what != null && typeof spec.what !== 'string') throw new Error(`rewind.what: one line that names the moment — got ${JSON.stringify(spec.what)}`);
    let t;
    try {
      t = typeof spec.at === 'number' ? spec.at : E.timeAt(spec.at);
    } catch (e) {
      throw new Error(`rewind: ${e.message}`);
    }
    if (!(t >= 0 && t <= E.DURATION + 1e-6)) throw new Error(`rewind: ${JSON.stringify(spec.at)} is ${(+t).toFixed(2)} s, outside the video (0–${E.DURATION.toFixed(2)} s)`);
    return { at: +t.toFixed(4), spec: spec.at, what: spec.what || null };
  }
  /** The rewind (and how far into it, 0…1 plus a short tail) at clock c, or null. */
  function rewindAt(c) {
    if (!MAP) return null;
    for (const o of MAP.overlays)
      if (o.kind === 'rewind' && c >= o.c0 - 0.04 && c < o.c0 + o.dur + 0.08) return { o, u: (c - o.c0) / o.dur };
    return null;
  }
  /** The VHS streak over a rewind: slices of the frame torn sideways, a rolling tracking band, scanlines and the ◀◀ mark. */
  function streak(ctx, F, hit) {
    const { o, u } = hit,
      env = Math.min(1, Math.max(0, (u * o.dur + 0.04) / 0.08), Math.max(0, (o.dur + 0.08 - u * o.dur) / 0.12)), // in fast, out a little slower
      speed = Math.min(1, Math.abs(easeOf(o.ease)(Math.min(1, u + 0.02)) - easeOf(o.ease)(Math.max(0, u - 0.02))) * 25 * o.back / o.dur / 4 + 0.35),
      k = env * speed,
      W = R.W,
      H = R.H,
      cv = ctx.canvas,
      s = cv.width / W,
      rnd = R.rng(R.seedOf(R.seed, 'timewarp:vhs', Math.round(F.t * 240)));
    if (!(k > 0.01)) return;
    const B = R.internals.buffer('timewarp:vhs', true);
    B.drawImage(cv, 0, 0, W, H);
    ctx.save();
    // the frame in torn bands: each slides sideways by its own seeded amount
    let y = 0;
    while (y < H) {
      const h = 18 + Math.floor(rnd() * 70),
        dx = (rnd() - 0.5) * 2 * 70 * k * (rnd() < 0.25 ? 2.2 : 1);
      ctx.drawImage(B.canvas, 0, Math.round(y * s), cv.width, Math.max(1, Math.round(Math.min(h, H - y) * s)), dx, y, W, Math.min(h, H - y));
      y += h;
    }
    // a colour fringe: the picture again, offset and added faintly
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.14 * k;
    ctx.drawImage(B.canvas, 9 * k, 0, W, H);
    ctx.globalCompositeOperation = 'source-over';
    // the tracking band: a strip of white noise rolling up the frame
    const band = H - ((u * 1.7 + 0.15) % 1) * (H + 220);
    for (let n = 0; n < 90; n++) {
      ctx.globalAlpha = (0.25 + 0.6 * rnd()) * k;
      ctx.fillStyle = rnd() < 0.5 ? '#ffffff' : '#c8c8d8';
      ctx.fillRect(rnd() * W, band + rnd() * 200, 20 + rnd() * 260, 2 + rnd() * 3);
    }
    // scanlines
    ctx.globalAlpha = 0.16 * k;
    ctx.fillStyle = '#000';
    for (let yy = 0; yy < H; yy += 6) ctx.fillRect(0, yy, W, 2);
    // the deck's mark
    ctx.globalAlpha = Math.min(1, env * 1.2);
    ctx.font = '700 64px sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillText('◀◀', 944, 1112);
    ctx.fillStyle = '#ffffff';
    ctx.fillText('◀◀', 940, 1108);
    ctx.restore();
  }

  const api = {
    TAPE,
    compile,
    worldAt,
    phiAt,
    holdsOf,
    crossings,
    jumpsOf,
    positionsOf,
    warpChannels,
    /** True when this video warps its clock (a map that keeps the clock exactly is no warp). */
    active: () => !!(MAP && !MAP.identity),
    /** The compiled map (null without one). */
    map: () => MAP,
    /** World seconds at clock seconds c (c itself without a map). */
    at: c => (MAP ? worldAt(MAP, c) : c),
    /** The clock spans in which the picture holds still: [[from, to]] (`reely judge` counts them as declared holds). */
    holds: () => holdsOf(MAP),
    /** The video's rewind moment ({ at, spec, what }) or null — what `reely judge` checks. */
    moment: () => MOMENT,
    momentOf,
    /** The audio map of the bounce at its rate: { pos, jumps } (see positionsOf). */
    positions: (sr, n, o) => positionsOf(MAP, sr, n, o),
    warp: (chs, sr, pos, jumps, o) => warpChannels(chs, sr, pos, jumps, o),
  };
  const def = R.extend({
    id: 'timewarp',
    order: 95, // its post hook (the rewind's streak) paints over the hud tracks
    about:
      "time as material — `time: [[clock, world, ease], …]` (freeze, ramp, reverse; { stutter: { at, len, repeats } }) and a scene's `rewind: { at, back, dur }` part the world's time from the clock's: the picture, the music and the effects follow the world (a freeze is a tape-stop, a ramp varispeed), the narration and the captions keep the clock",
    keys: { video: ['time', 'rewind'], scene: ['rewind'] },
    boot(env) {
      MAP = null;
      const E = envOf(env.video, env);
      try {
        MOMENT = momentOf(env.video, E);
      } catch (e) {
        MOMENT = null;
      }
      MAP = compile(env.video, E);
      // a freeze that runs over a cut: the picture still holds the scene before while the clock (the narration, the
      // captions) is already in the next. Often a decision, sometimes an accident — a warning (reely check prints it).
      for (const line of crossings(MAP, E)) if (root.console) root.console.warn(line);
    },
    /**
     * record.py's scene cache: scene i's clock span may show the WORLD of other scenes (a freeze that runs late over the
     * cut, a reverse back into the scene before, a catch-up ahead into the next). Its frames then depend on those scenes'
     * definitions too — named here, so editing one re-records every segment that shows it. '' when the span shows only
     * scene i and the one before it (the fingerprint has both already); the map itself is in it as the video key `time`.
     */
    fingerprint(i) {
      if (!MAP || MAP.identity) return '';
      const v = R._video,
        S0 = R.SCENE_STARTS[i],
        S1 = S0 + R.SCENE_DURS[i],
        D = R.DURATION,
        seen = new Set();
      for (let c = S0; c < S1; c += 1 / 48) {
        let w = worldAt(MAP, c);
        w = MAP.loop ? ((w % D) + D) % D : Math.min(D, Math.max(0, w));
        const j = R.internals.sceneAt(w);
        if (j !== i) seen.add(j);
        if (j > 0 && j - 1 !== i) seen.add(j - 1); // its incoming cut shows the scene before it
      }
      seen.delete(i - 1);
      if (!seen.size || !v) return '';
      const ser = x => JSON.stringify(x === undefined ? null : x, (k, val) => (typeof val === 'function' ? 'fn:' + val.toString() : val));
      return `|timewarp:${[...seen].sort((a, b) => a - b).map(j => `${j}=${ser(v.scenes[j])}`).join(',')}`;
    },
    /** The one question the engine asks (worldTime): the world at clock t. Nothing without a map. */
    time(w) {
      return MAP ? worldAt(MAP, w) : undefined;
    },
    post(ctx, F) {
      if (!MAP || !MAP.overlays.length) return;
      const hit = rewindAt(F.t);
      if (hit) streak(ctx, F, hit);
    },
    validate(video, env) {
      const out = [];
      if (video && video.rewind != null)
        try {
          momentOf(video, envOf(video, env || {}));
        } catch (e) {
          out.push(e.message);
        }
      if (!wants(video)) return out;
      try {
        compile(video, envOf(video, env || {}));
      } catch (e) {
        out.push(e.message);
      }
      return out;
    },
    catalog: [
      {
        title: 'Time warps (`time: [[clock, world, ease], …]` next to `scenes`, global times; a scene\'s `rewind`)',
        columns: ['warp', 'write', 'the picture', 'the music and the effects'],
        rows: [
          ['freeze', "[['2:@stop', '2:@stop'], ['2:@stop+0.6', '2:@stop']]", 'holds the frame (a declared hold for `reely judge`)', `a tape-stop: pitch and speed fall together over ${TAPE} s`],
          ['ramp', "[['3:0', '3:0'], ['3:2', '3:0.8']]", 'slow motion (0.4×) or, covering more world than clock, a speed-up', 'varispeed: slower is lower'],
          ['reverse', "[['3:2', '3:2'], ['3:3', '3:1']]", 'runs backwards', 'plays backwards'],
          ['catch up', "['4:0', '4:0', 'outExpo']", 'brings the world back to the clock (needed before the end of a narrated video)', 'a fast spin back into step'],
          ['stutter', "{ stutter: { at: '@bar#4', len: 'beat', repeats: 4 } }", 'repeats [at, at + len) and runs on in step', 'a grain looped at zero crossings'],
          ['rewind', "scene: { rewind: { at: '@word', back: 1.5, dur: 0.6 } }", 'a VHS rewind of the last `back` seconds, then the replay; back on the clock at the next cut', 'the tape scrubbed backwards'],
          ['the rewind moment', "video: rewind: '7:@brain' (or { at, what })", 'nothing: it names the beat built to be replayed; `reely judge` checks the picture or the sound marks it', 'the same'],
        ],
      },
    ],
  });
  for (const k of Object.keys(api)) if (!(k in def)) def[k] = api[k];
  R.timewarp = def;
})(typeof window !== 'undefined' ? window : globalThis);
