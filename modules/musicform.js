/*!
 * modules/musicform.js — the generative score with a form: an intro, a build, a drop on the peak, the landing
 * ─────────────────────────────────────────────────────────────────────────────
 * Without a form the score (audio.js compose) plays one texture from the first bar to the last, its intensity following the
 * director's arc or the tension curve. With one it is shaped like a piece of music:
 *
 *   music: { form: 'auto' }                    the sections from the tension curve (modules/tension.js) — the drop on its
 *                                              peak, the build on the climb before it — or, without a curve, from the
 *                                              director's arc (the drop where its most intense scene starts)
 *   music: { form: [['@start', 'intro'], ['3:0', 'build'], ['5:@peak', 'drop'], ['7:0', 'landing']] }   written: [time,
 *                                              section] on the video's timeline, in time order
 *   music: { form: { sections: 'auto' | [ … ], silence: 'beat', hush: 'music', riser: true, impact: true } }
 *   scene: { form: 'drop' }  ·  { form: { section: 'drop', at: '@word' } }    a section starts with this scene (or on its
 *                                              word); the video's own sections inside that scene give way to it
 *
 * Every section starts on the bar line nearest to its time (a form is musical: the score's bars are its grid).
 *   intro     the pad alone, darker and lower; no sub, a sparse arpeggio
 *   build     the filter opens, the arpeggio thickens, the sub comes in — the last bar's arpeggio doubles its rate and a
 *             riser climbs into the drop
 *   drop      everything: the brightest pad, the arpeggio in full, the sub pumping on every beat; an impact on its first
 *             beat (a sub drop under the chord) — and before it a declared silence (`silence`, default one beat: the
 *             music bus muted, `hush: 'all'` the whole mix), a mute the judge reads as on purpose
 *   landing   the warm afterglow: the pad settles, a sparse arpeggio, the sub without its pulse
 * The section shapes multiply what the intensity gives (SHAPES below); `silence: false`, `riser: false` and
 * `impact: false` leave those out. Section anchors: '@drop', '@section:build' (modules/beats.js) on the generative score.
 * Pure: the same video and timing give the same sections, the same notes. A video without a form composes exactly as before.
 */
(function (root) {
  'use strict';
  const R = root.Reel;
  if (!R || !R.extend) return;

  const NAMES = ['intro', 'build', 'drop', 'landing'],
    KEYS = ['sections', 'silence', 'hush', 'riser', 'impact'],
    SCENE_KEYS = ['section', 'at'],
    HUSH = ['music', 'all'],
    LENGTHS = { half: 0.5, beat: 1, bar: 4 }, // a silence in beats
    MIN_BARS = 4, // the shortest score a form fits in
    BUILD = [2, 4], // an automatic build's bars: at least, at most
    DROP = [2, 4];
  /**
   * What each section does to a bar of the score: pad level, filter cutoff, arpeggio density (the chance a step plays) and
   * level, sub level (0: none) — a pair [from, to] climbs over the section — and `pulse`, the sub's pumps a beat (at least).
   */
  const SHAPES = {
    intro: { about: 'the pad alone, darker and lower; no sub, a sparse arpeggio', level: 0.3, pad: 0.8, cutoff: 0.7, arp: 0.4, arpGain: 0.8, sub: 0 },
    build: { about: "the filter opens, the arpeggio thickens, the sub comes in; the last bar's arpeggio doubles and a riser climbs into the drop", level: [0.45, 0.9], pad: [0.85, 1.1], cutoff: [0.75, 1.45], arp: [0.6, 1.15], arpGain: [0.85, 1.05], sub: [0.6, 1] },
    drop: { about: 'everything: the brightest pad, the full arpeggio, the sub pumping on every beat; an impact on its first beat after a declared silence', level: 1, pad: 1.15, cutoff: 1.5, arp: 1.25, arpGain: 1.1, sub: 1.3, pulse: 1 },
    landing: { about: 'the afterglow: the pad settles warm, a sparse arpeggio, the sub without its pulse', level: 0.4, pad: 0.9, cutoff: 0.8, arp: 0.5, arpGain: 0.8, sub: 0.8, pulse: -1 },
  };
  const quote = v => (typeof v === 'string' ? `'${v}'` : JSON.stringify(v)),
    num = v => typeof v === 'number' && isFinite(v),
    isObj = v => v && typeof v === 'object' && !Array.isArray(v),
    clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  function lev(a, b) {
    const m = a.length,
      n = b.length,
      d = Array.from({ length: m + 1 }, (_, i) => [i].concat(new Array(n).fill(0)));
    for (let j = 1; j <= n; j++) d[0][j] = j;
    for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[m][n];
  }
  /** ' — did you mean 'x'?' for a near miss of one of `names`, else ''. */
  const mean = (k, names) => {
    const low = String(k).toLowerCase(),
      hit = names.map(n => [n, lev(low, n.toLowerCase())]).filter(x => x[1] <= 2 || (low.length >= 3 && x[0].startsWith(low.slice(0, 3)))).sort((a, b) => a[1] - b[1])[0];
    return hit ? ` — did you mean '${hit[0]}'?` : '';
  };

  /**
   * The video's `music.form` → { cfg, problems }: cfg { sections: 'auto' | rows | null, silence (beats, or { s: seconds }),
   * hush, riser, impact } or null (no form).
   */
  function read(spec) {
    const problems = [],
      bad = p => problems.push(p);
    if (spec == null || spec === false) return { cfg: null, problems };
    let o;
    const bare = Array.isArray(spec);
    if (spec === 'auto' || bare) o = { sections: spec };
    else if (isObj(spec)) o = spec;
    else {
      bad(`music.form: 'auto', [[time, section], …] or { sections, silence, hush, riser, impact } — got ${quote(spec)}${typeof spec === 'string' ? mean(spec, ['auto']) : ''}`);
      return { cfg: null, problems };
    }
    for (const k of Object.keys(o)) if (!KEYS.includes(k)) bad(`music.form: no key '${k}'${mean(k, KEYS)} (it takes ${KEYS.join(', ')})`);
    const cfg = { sections: null, silence: 1, hush: 'music', riser: true, impact: true };
    const s = o.sections == null ? 'auto' : o.sections;
    if (s === 'auto') cfg.sections = 'auto';
    else if (Array.isArray(s)) {
      if (!s.length) bad("music.form: an empty list — write rows [[time, section], …] or 'auto'");
      s.forEach((row, n) => {
        const p = `music.form${bare ? '' : '.sections'}[${n}]`;
        if (!Array.isArray(row) || row.length !== 2) return bad(`${p}: a row is [time, section] — e.g. ['5:@peak', 'drop'] — got ${quote(row)}`);
        if (!NAMES.includes(row[1])) bad(`${p}[1]: no section ${quote(row[1])}${typeof row[1] === 'string' ? mean(row[1], NAMES) : ''} (the sections: ${NAMES.join(', ')})`);
      });
      cfg.sections = s;
    } else bad(`music.form.sections: 'auto' or rows [[time, section], …] — got ${quote(s)}`);
    if (o.silence != null) {
      if (o.silence === false) cfg.silence = 0;
      else if (typeof o.silence === 'string' && LENGTHS[o.silence]) cfg.silence = LENGTHS[o.silence];
      else if (num(o.silence) && o.silence >= 0.05 && o.silence <= 2) cfg.silence = { s: o.silence };
      else bad(`music.form.silence: the declared silence before a drop — 'half', 'beat' (default), 'bar', seconds 0.05–2, or false — got ${quote(o.silence)}${typeof o.silence === 'string' ? mean(o.silence, Object.keys(LENGTHS)) : ''}`);
    }
    if (o.hush != null) {
      if (HUSH.includes(o.hush)) cfg.hush = o.hush;
      else bad(`music.form.hush: what the silence before a drop mutes — 'music' (the score; default) or 'all' (the whole mix, the voice too) — got ${quote(o.hush)}${typeof o.hush === 'string' ? mean(o.hush, HUSH) : ''}`);
    }
    for (const k of ['riser', 'impact'])
      if (o[k] != null) {
        if (typeof o[k] === 'boolean') cfg[k] = o[k];
        else bad(`music.form.${k}: true or false — got ${quote(o[k])}`);
      }
    return { cfg, problems };
  }

  /** A scene's `form` → { section, at } or a problem line. */
  function readScene(v, i, bad) {
    const p = `scene ${i + 1}: form`;
    if (typeof v === 'string') {
      if (NAMES.includes(v)) return { section: v, at: 0 };
      bad(`${p}: no section ${quote(v)}${mean(v, NAMES)} (the sections: ${NAMES.join(', ')})`);
      return null;
    }
    if (!isObj(v)) {
      bad(`${p}: a section ('${NAMES.join("' | '")}') or { section, at } — got ${quote(v)}`);
      return null;
    }
    for (const k of Object.keys(v)) if (!SCENE_KEYS.includes(k)) bad(`${p}: no key '${k}'${mean(k, SCENE_KEYS)} (it takes ${SCENE_KEYS.join(', ')})`);
    if (!NAMES.includes(v.section)) {
      bad(`${p}.section: ${v.section == null ? 'missing' : `no section ${quote(v.section)}${typeof v.section === 'string' ? mean(v.section, NAMES) : ''}`} (the sections: ${NAMES.join(', ')})`);
      return null;
    }
    return { section: v.section, at: v.at == null ? 0 : v.at };
  }

  /** Does the video ask for a form? */
  const wants = video => !!video && ((isObj(video.music) && video.music.form != null && video.music.form !== false) || (Array.isArray(video.scenes) && video.scenes.some(s => isObj(s) && s.form != null)));

  /**
   * The automatic sections over `n` bars of `bar` seconds, from a level 0…1 at each time (the tension curve, or the
   * director's arc scene by scene): the drop on the bar line nearest the first peak (never in the first two bars, never
   * after the last), the build on the climb before it (2–4 bars), the drop while the level stays above the middle of its
   * fall (2–4 bars), an intro before the build and a landing after the drop when there is room. → [[bar, name], …]
   */
  function auto(n, bar, level) {
    const D = n * bar,
      step = bar / 8;
    let peak = 0,
      top = -Infinity;
    for (let k = 0; k * step <= D - 1e-9; k++) {
      const v = level(k * step);
      if (v > top + 1e-9) (top = v), (peak = k * step);
    }
    const lo = Math.max(0, peak - step); // the peak to a sixty-fourth of a bar: the drop takes the bar line nearest to it
    for (let k = 0; k <= 16; k++) {
      const t = lo + (k * step) / 8,
        v = t <= D ? level(t) : -Infinity;
      if (v > top + 1e-9 || (t < peak && v >= top - 1e-9)) (top = Math.max(top, v)), (peak = t); // higher, or as high and sooner
    }
    const mid = b => level(Math.min(D - 1e-6, b * bar + bar / 2)),
      bD = clamp(Math.round(peak / bar), 2, n - 1);
    let bB = bD - 1;
    while (bB > 0 && bD - bB < BUILD[1] && mid(bB - 1) <= mid(bB) + 1e-9) bB--;
    bB = Math.max(0, Math.min(bB, bD - BUILD[0]));
    let low = Infinity;
    for (let b = bD; b < n; b++) low = Math.min(low, mid(b));
    const half = mid(bD) - (mid(bD) - low) / 2;
    let bE = bD + 1;
    while (bE < n && bE - bD < DROP[1] && mid(bE) >= half - 1e-9) bE++;
    bE = Math.min(n, Math.max(bE, bD + DROP[0]));
    const rows = [];
    if (bB > 0) rows.push([0, 'intro']);
    rows.push([bB, 'build'], [bD, 'drop']);
    if (bE < n) rows.push([bE, 'landing']);
    return rows;
  }

  /**
   * The form of a video → { sections: [{ name, bar, t, endBar, end }], silences: [{ t0, t1, bus }], drops: [t], cfg,
   * source: 'tension' | 'arc' | 'written', problems } (sections null when the video has none).
   * ctx: { bar (s), D, starts, timeAt, timeOf, tension (T → 0…1, or null) or curve (() → that, read only for 'auto'), intensity ([per scene]), words ([{ w, t0, t1 }]) }.
   */
  function plan(video, ctx) {
    const out = { sections: null, silences: [], drops: [], cfg: null, source: null, problems: [] },
      bad = p => out.problems.push(p);
    if (!wants(video)) return out;
    const r = read(isObj(video.music) ? video.music.form : null);
    r.problems.forEach(bad);
    const cfg = r.cfg || { sections: null, silence: 1, hush: 'music', riser: true, impact: true };
    out.cfg = cfg;
    const bar = ctx.bar,
      D = ctx.D,
      n = Math.max(1, Math.round(D / bar)), // compose()'s bar count
      starts = ctx.starts || [0],
      scenes = Array.isArray(video.scenes) ? video.scenes : [],
      toBar = t => Math.round(t / bar + 1e-9);
    const time = (v, p, i) => {
      try {
        if (num(v)) return i == null ? v : starts[i] + v;
        if (typeof v !== 'string') throw new Error(`a time — seconds or an anchor (${i == null ? "'5:@word'" : "'@word'"}) — got ${quote(v)}`);
        return i == null ? ctx.timeAt(v) : starts[i] + ctx.timeOf(i, v);
      } catch (e) {
        bad(`${p}: ${String(e.message).replace(/^scene \d+: /, '')}`);
        return undefined;
      }
    };
    let rows = []; // [bar, name, path]
    if (cfg.sections === 'auto') {
      if (n < MIN_BARS) bad(`music.form: 'auto' needs a score of at least ${MIN_BARS} bars, and this video has ${n} (${bar.toFixed(2)} s a bar) — write the sections, or leave the form out`);
      else {
        const curve = typeof ctx.curve === 'function' ? ctx.curve() : ctx.tension; // read only here: a written form never asks the curve
        out.source = curve ? 'tension' : 'arc';
        const lv = curve
          ? curve
          : t => {
              let i = 0;
              while (i < starts.length - 2 && t + 1e-6 >= starts[i + 1]) i++;
              const v = (ctx.intensity || [])[i];
              return num(v) ? v : 0.5;
            };
        rows = auto(n, bar, lv).map(([b, name]) => [b, name, "music.form 'auto'"]);
      }
    } else if (Array.isArray(cfg.sections)) {
      out.source = 'written';
      const path = isObj(video.music.form) ? 'music.form.sections' : 'music.form';
      cfg.sections.forEach((row, k) => {
        if (!Array.isArray(row) || row.length !== 2 || !NAMES.includes(row[1])) return;
        const t = time(row[0], `${path}[${k}][0]`);
        if (t === undefined) return;
        if (!(t >= -1e-6 && t < D)) return bad(`${path}[${k}][0]: ${quote(row[0])} is ${t.toFixed(3)} s, outside the video (0–${D.toFixed(3)} s)`);
        rows.push([toBar(t), row[1], `${path}[${k}]`, t]);
      });
    }
    // a scene's own section: the video's rows inside that scene give way to it
    const own = [];
    scenes.forEach((sc, i) => {
      if (!isObj(sc) || sc.form == null) return;
      const s = readScene(sc.form, i, bad);
      if (!s) return;
      const t = time(s.at, `scene ${i + 1}: form.at`, i);
      if (t !== undefined) own.push([i, s, t]);
    });
    // …and a scene that pins the drop of an automatic form moves the whole form with it (the build before it, the
    // landing after it keep their lengths; the intro stays on the first bar)
    const pin = cfg.sections === 'auto' ? own.find(o => o[1].section === 'drop') : null,
      was = pin ? rows.find(x => x[1] === 'drop') : null;
    if (pin && was) {
      const dt = toBar(pin[2]) - was[0];
      rows = rows.filter(x => x[0] === 0 || (x[0] + dt > 0 && x[0] + dt < n)).map(x => (x[0] === 0 ? x : [x[0] + dt, x[1], x[2]]));
    }
    own.forEach(([i, s, t]) => {
      const a = toBar(starts[i]),
        b = toBar(starts[i + 1] == null ? D : starts[i + 1]);
      rows = rows.filter(x => x.scene != null || !(x[0] >= a && x[0] < b));
      const row = [toBar(t), s.section, `scene ${i + 1}: form`, t];
      row.scene = i;
      rows.push(row);
      if (!out.source || out.source === 'tension' || out.source === 'arc') out.source = out.source ? out.source + '+scenes' : 'written';
    });
    rows.sort((x, y) => x[0] - y[0]);
    // two automatic rows of one section in a row are one section (a scene's own row is never merged away)
    rows = rows.filter((x, k) => !k || x[1] !== rows[k - 1][1] || x.scene != null || !/'auto'/.test(x[2]));
    for (let k = 0; k < rows.length; k++) {
      const [b, , p, t] = rows[k];
      if (b >= n) bad(`${p}: ${t == null ? `bar ${b}` : `${t.toFixed(3)} s`} starts on bar ${b + 1}, and the score has ${n} (${bar.toFixed(2)} s a bar) — a section starts inside the video`);
      if (k && rows[k - 1][0] === b) bad(`${p}: on the same bar as ${rows[k - 1][2]} (bar ${b + 1}: every section starts on the bar line nearest to its time, ${bar.toFixed(2)} s apart) — move one of them`);
    }
    if (out.problems.length || !rows.length) return out;
    // the written rows keep their order in time: a row written before an earlier one is a problem
    if (out.source === 'written' && Array.isArray(cfg.sections)) {
      const own = rows.filter(x => x.scene == null && x[2].startsWith('music'));
      const order = own.map(x => +x[2].replace(/^.*\[(\d+)\]$/, '$1'));
      for (let k = 1; k < order.length; k++)
        if (order[k] < order[k - 1]) bad(`${own[k - 1][2]}: ${own[k - 1][3].toFixed(3)} s comes before ${own[k][2]} (${own[k][3].toFixed(3)} s), which is written above it — write the sections in time order`);
      if (out.problems.length) return out;
    }
    out.sections = rows.map((x, k) => {
      const endBar = k + 1 < rows.length ? rows[k + 1][0] : n;
      return { name: x[1], bar: x[0], t: +(x[0] * bar).toFixed(6), endBar, end: +Math.min(D, endBar * bar).toFixed(6) };
    });
    // the drops: each one's declared silence before it, on the bar line
    const beat = bar / 4,
      len = cfg.silence ? (num(cfg.silence) ? cfg.silence * beat : cfg.silence.s) : 0;
    out.sections.forEach((s, k) => {
      if (s.name !== 'drop') return;
      out.drops.push(s.t);
      if (!len || s.bar === 0) return;
      const prev = out.sections[k - 1],
        room = s.t - (prev ? prev.t : 0);
      const t0 = +(s.t - Math.min(len, room / 2)).toFixed(6),
        t1 = +(s.t - 0.005).toFixed(6); // the mute opens 5 ms before the drop: its first beat sounds whole
      if (cfg.hush === 'all')
        for (const w of ctx.words || [])
          if (w.t1 > t0 && w.t0 < t1) {
            bad(`music.form: the silence before the drop at ${s.t.toFixed(3)} s (${t0.toFixed(3)}–${s.t.toFixed(3)} s, hush: 'all') cuts the word “${String(w.w).replace(/[*]/g, '')}” (${w.t0.toFixed(2)}–${w.t1.toFixed(2)} s) — hush: 'music' keeps the voice, or move the drop, or shorten the silence`);
            break;
          }
      out.silences.push({ t0, t1, bus: cfg.hush === 'all' ? 'master' : 'music', form: true });
    });
    return out;
  }

  /**
   * The shape of bar `b` of the score under a plan: null outside every section, else { name, k (0…1 through the section,
   * at the bar's middle), last (the section's last bar), next (the section after it), pad, cutoff, arp, arpGain, sub, pulse }.
   */
  function at(form, b) {
    const S = form && form.sections;
    if (!S) return null;
    let s = null,
      k = 0;
    for (; k < S.length; k++)
      if (b >= S[k].bar && b < S[k].endBar) {
        s = S[k];
        break;
      }
    if (!s) return null;
    const sh = SHAPES[s.name],
      u = (b - s.bar + 0.5) / Math.max(1, s.endBar - s.bar),
      v = x => (Array.isArray(x) ? x[0] + (x[1] - x[0]) * u : x);
    return { name: s.name, k: u, last: b === s.endBar - 1, next: S[k + 1] ? S[k + 1].name : null, nextT: S[k + 1] ? S[k + 1].t : null, level: v(sh.level), pad: v(sh.pad), cutoff: v(sh.cutoff), arp: v(sh.arp), arpGain: v(sh.arpGain), sub: v(sh.sub), pulse: sh.pulse || 0 };
  }

  // ── the registered video's form (for the section anchors and describe()) ────────────────────────────────────────
  let CACHE = { video: null, D: NaN, bar: NaN, form: null },
    busy = false;
  /** The director's arc for the registered video, scene by scene (Reel.beats after boot, else the plan itself). */
  function intensities(video) {
    if (Array.isArray(R.beats) && R.beats.length === R.SCENES) return R.beats.map(b => (b && num(b.intensity) ? b.intensity : 0.5));
    if (!R.director || !R.director.plan) return [];
    try {
      const m = root.__PAGE_META__ || root.__VIDEO_META__ || {};
      return R.director.plan(m.title, video.beats, { scenes: R.SCENES, sceneDuration: R.SCENE_DUR }).map(b => b.intensity);
    } catch (e) {
      return [];
    }
  }
  /** The tension curve of a video as T → 0…1, or null (no curve, or one that cannot be read: its own check says why). */
  function curveOf(video) {
    const T = R.tension;
    if (!T || !T.compile || typeof T.at !== 'function') return null;
    const has = video && (video.tension != null || (Array.isArray(video.scenes) && video.scenes.some(s => isObj(s) && s.tension != null)));
    if (!has) return null;
    try {
      T.compile(video);
    } catch (e) {
      if (/form anchor/.test(String(e.message)))
        throw new Error("music.form: 'auto' follows the tension curve, and the curve is timed on the form itself (a form anchor: '@drop', '@section:…') — time the curve in seconds, words or bars ('@bar#8'), or write the form's sections");
      return null;
    }
    if (video !== R._video) return null; // Reel.tension.at reads the registered video's curve
    return t => T.at(t);
  }
  /** The engine's words on the video's timeline (the narration manifest's), for the silence's check. */
  function wordsOf(env) {
    const N = (env && env.narration) || (root.__VIDEO_META__ || {}).narration;
    if (!N || !Array.isArray(N.scenes)) return [];
    return N.scenes.flatMap(s => (s.words || []).map(w => ({ w: w[0], t0: +w[1], t1: +w[2] })));
  }
  /** The plan of a video under the engine's timing; `bar` from the score's grid (Reel.audio.grid) unless given. */
  function planOf(video, env = {}) {
    if (busy)
      throw new Error("music.form: a form anchor ('@drop', '@section:…') times the form itself — 'auto' follows the tension curve, so the curve (or a section) cannot be timed on the form's own sections: write those times in seconds, words or bars ('@bar#8')");
    busy = true;
    try {
      const bar = num(env.bar) ? env.bar : R.audio && R.audio.grid ? R.audio.grid().bar : NaN;
      if (!(bar > 0)) return { sections: null, silences: [], drops: [], cfg: null, source: null, problems: ['music.form: the score has no tempo here (the form is the generative score\'s)'] };
      return plan(video, {
        bar,
        D: num(env.DURATION) ? env.DURATION : R.DURATION,
        starts: env.STARTS || R.SCENE_STARTS,
        timeAt: env.timeAt || R.timeAt,
        timeOf: env.timeOf || R.timeOf,
        tension: null,
        curve: 'tension' in env ? () => env.tension : () => curveOf(video),
        intensity: env.intensity || intensities(video),
        words: env.words || wordsOf(env),
      });
    } finally {
      busy = false;
    }
  }
  /** The registered video's form (cached): what '@drop' and '@section:build' read on the generative score. */
  function current() {
    const v = R._video;
    if (!wants(v)) return null;
    const bar = R.audio && R.audio.grid ? R.audio.grid().bar : NaN;
    if (CACHE.video !== v || CACHE.D !== R.DURATION || CACHE.bar !== bar) CACHE = { video: v, D: R.DURATION, bar, form: planOf(v) };
    return CACHE.form;
  }
  /** The form's sections as a beat grid's sections ({ t, label }) — for modules/beats.js. */
  function sections() {
    const f = current();
    return f && f.sections && !f.problems.length ? f.sections.map(s => ({ t: s.t, label: s.name })) : [];
  }
  /** audio.js: the form the score plays, or null — `env` the session's own timing (bar, DURATION, STARTS, tension, intensity, words). */
  function forScore(video, env) {
    if (!R.ext || !R.ext('musicform') || !wants(video)) return null;
    const f = planOf(video, env);
    if (f.problems.length) throw new Error(f.problems[0]);
    return f.sections ? f : null;
  }

  R.musicform = { read, plan, at, auto, wants, current, sections, forScore, planOf, NAMES, SHAPES, LENGTHS };
  R.extend({
    id: 'musicform',
    order: 63,
    about:
      "music with a form — `music: { form: 'auto' | [[time, section], …] }` or a scene's `form: 'drop'`: the generative score plays an intro, a build (the filter opening, the arpeggio doubling, a riser), a drop on the tension peak (an impact after a declared silence: a mute of the music bus, or `hush: 'all'`) and the landing; '@drop' and '@section:build' anchors on the score",
    keys: { scene: ['form'], audio: ['form'], meta: ['music'] },
    catalog: [
      {
        title: "Music form (`music: { form: 'auto' }` — from the tension curve or the director's arc — or `[[time, section], …]`, or a scene's `form: 'drop'`)",
        columns: ['section', 'what the score does'],
        rows: NAMES.map(n => [n, SHAPES[n].about]),
      },
      {
        title: "Form keys (`music: { form: { … } }`)",
        columns: ['key', 'default', 'what it does'],
        rows: [
          ['sections', "'auto'", "'auto' (the drop on the tension peak, else on the director's most intense scene) or rows [[time, section], …]; every section starts on the nearest bar line"],
          ['silence', "'beat'", "the declared silence before a drop: 'half' · 'beat' · 'bar' · seconds 0.05–2 · false — a mute the judge's dead-air and loudness checks read as on purpose"],
          ['hush', "'music'", "what the silence mutes: 'music' (the score) or 'all' (the whole mix; refused when it would cut a word)"],
          ['riser', 'true', "a riser over the build's last bar, into the drop"],
          ['impact', 'true', "a sub drop under the chord on the drop's first beat"],
        ],
      },
    ],
    validate(video, env) {
      if (!wants(video)) return [];
      const out = [];
      const meta = (env && env.meta) || {};
      if (meta.music && meta.music.file) out.push(`music.form: the form is the generative score's, and //@music file=${meta.music.file} replaces it — remove the form, or the file`);
      let f;
      try {
        f = planOf(video, env || {});
      } catch (e) {
        return out.concat([e.message]);
      }
      return out.concat(f.problems);
    },
  });
})(typeof window !== 'undefined' ? window : globalThis);
