/*!
 * modules/arrange.js — the generative score arranged: sections on bar lines, a groove, a bass line, a progression, a motif
 * ─────────────────────────────────────────────────────────────────────────────
 * Opt-in: `//@music mood=playful key=A tempo=112 arrange=on` (or a video-level `music: { arrange: true | { … } }`). Without
 * it the score (audio.js compose) is the pad, sub and arpeggio it always was — a video that does not ask composes, and
 * sounds, exactly as before. With it the score is written like a short piece of production music:
 *
 *   sections   intro · verse · build · drop · breakdown · outro, each on a bar line. 'auto': the drop on the tension curve's
 *              peak (modules/tension.js; else the director's most intense scene), a build of 1–2 bars before it, a
 *              filtered breakdown after a long drop, an intro and an outro. A //@loop on video has no intro and no
 *              outro: it opens on its verse and its last section is a turnaround as dense as the verse it runs into.
 *              `music.form` (modules/musicform.js), when the video has one, gives its sections instead (landing → outro).
 *   harmony    a progression per mood (scale degrees, one chord a bar): the verse's, and another for the drop and the
 *              breakdown; each section starts at its progression's head. The last bar resolves home (I) — in a loop it
 *              is the dominant (V) instead, so the harmony turns back to the opening chord AT the seam.
 *   groove     a quiet drum kit synthesised in audio.js (kick, clap or snare, rim, closed / open hat, shaker, toms, a
 *              crash) on 16-step patterns per feel and density; fills on the last beat before a new section, a snare
 *              roll and a riser over the build's last bar, a crash on the first beat of a drop.
 *   bass       a line per feel on the chord roots (root, fifth, octave), plucked through a low-pass.
 *   motif      a two-bar melody drawn once per video from its seed (a rhythm and a contour on the chord's scale steps): the
 *              verse states it and answers it, the drop plays it an octave up, doubled; the breakdown filters it; the
 *              intro hints at its first bar. Every statement is the same motif on the bar's chord: it returns.
 *
 * Feels (`feel`, default from the mood): float (dreamy, calm — half time, soft), bounce (playful, upbeat), glow (wonder),
 * pulse (tense — half time, toms), drive (tech — four on the floor, offbeat hats).
 * `music: { arrange: { feel, drums: 0…2, bass: false, motif: false | seed, sections: 'auto' | [[time, section], …] } }`.
 * Pure: compose() returns data (events with times in seconds); the same video gives the same notes. audio.js plays them.
 */
(function (root) {
  'use strict';
  const R = root.Reel;
  if (!R || !R.extend) return;

  const NAMES = ['intro', 'verse', 'build', 'drop', 'breakdown', 'outro'],
    KEYS = ['feel', 'drums', 'bass', 'motif', 'sections'],
    STEPS = 16;
  const quote = v => (typeof v === 'string' ? `'${v}'` : JSON.stringify(v)),
    num = v => typeof v === 'number' && isFinite(v),
    isObj = v => v && typeof v === 'object' && !Array.isArray(v),
    clamp = (v, a, b) => Math.max(a, Math.min(b, v)),
    lerp = (a, b, k) => a + (b - a) * k;

  /** The mood's progressions [verse, drop] in scale degrees, one chord a bar, and its feel. */
  // prettier-ignore
  const MOOD_ARR = {
    dreamy:  { feel: 'float',  prog: [[1, 5, 6, 4], [4, 1, 5, 6]] },
    calm:    { feel: 'float',  prog: [[1, 4, 1, 5], [6, 4, 1, 5]] },
    playful: { feel: 'bounce', prog: [[1, 5, 6, 4], [4, 5, 3, 6]] },
    upbeat:  { feel: 'bounce', prog: [[1, 5, 6, 4], [6, 4, 1, 5]] },
    wonder:  { feel: 'glow',   prog: [[1, 2, 6, 5], [6, 4, 1, 5]] },
    tense:   { feel: 'pulse',  prog: [[1, 2, 1, 7], [6, 7, 1, 2]] },
    tech:    { feel: 'drive',  prog: [[1, 6, 3, 7], [6, 7, 1, 1]] },
  };
  /**
   * The feels: 16-step patterns per part and density ('light' the verse, intro and outro; 'full' the drop; 'build';
   * 'break' the breakdown). A drum part: x a hit, X an accent, . rest. The bass: R root, 3 third, 5 fifth, O octave,
   * - holds the note before, . rest. `snare` names the backbeat's voice (clap | snare | rim), `swing` delays the off 16ths
   * (share of a 16th), `fill` the voice of the fills (snare | tom | rim).
   */
  // prettier-ignore
  const FEELS = {
    float: {
      about: 'half time and soft: a low kick on one, a rim on three, a shaker in eighths',
      snare: 'rim', fill: 'rim', swing: 0, kickTone: 0.8,
      kick:  { light: 'x...............', full: 'x.........x.....', build: 'x.......x.......', brk: '' },
      snr:   { light: '........x.......', full: '........x.......', build: '........x.......', brk: '' },
      hat:   { light: '', full: '..x...x...x...x.', build: 'x.x.x.x.x.x.x.x.', brk: '' },
      ohat:  { light: '', full: '', build: '', brk: '' },
      perc:  { light: 'x.x.x.x.x.x.x.x.', full: 'x.x.x.x.x.x.x.x.', build: 'xxxxxxxxxxxxxxxx', brk: 'x...x...x...x...' },
      bass:  { light: 'R-------5-------', full: 'R-------5---O---', build: 'R---R---R---R---', brk: 'R---------------' },
    },
    bounce: {
      about: 'pop on the beat: a bouncing kick, claps on two and four, eighth hats, a pushed bass',
      snare: 'clap', fill: 'snare', swing: 0.1, kickTone: 1,
      kick:  { light: 'x.....x...x.....', full: 'x...x...x...x...', build: 'x...x...x...x...', brk: '' },
      snr:   { light: '....x.......x...', full: '....x.......x...', build: '....x.......x...', brk: '' },
      hat:   { light: 'x.x.x.x.x.x.x.x.', full: 'x.x.x.x.x.x.x.x.', build: 'xxxxxxxxxxxxxxxx', brk: '' },
      ohat:  { light: '', full: '..x...x...x...x.', build: '', brk: '' },
      perc:  { light: '...x.......x....', full: '..x...x.x...x.x.', build: '', brk: 'x...x...x...x...' },
      bass:  { light: 'R...R.5.R...O.5.', full: 'R.R.O.R.R.R.O.5.', build: 'R.R.R.R.R.R.R.R.', brk: 'R-------5-------' },
    },
    glow: {
      about: 'a soft backbeat: kick on one and the and of three, a rim on two and four, a shaker',
      snare: 'rim', fill: 'snare', swing: 0.06, kickTone: 0.9,
      kick:  { light: 'x.........x.....', full: 'x.....x...x.....', build: 'x...x...x...x...', brk: '' },
      snr:   { light: '....x.......x...', full: '....x.......x...', build: '....x.......x...', brk: '' },
      hat:   { light: '', full: 'x.x.x.x.x.x.x.x.', build: 'xxxxxxxxxxxxxxxx', brk: '' },
      ohat:  { light: '', full: '..............x.', build: '', brk: '' },
      perc:  { light: 'x.x.x.x.x.x.x.x.', full: '..x...x...x...x.', build: '', brk: 'x...x...x...x...' },
      bass:  { light: 'R---..R-5---..O-', full: 'R-.RR-.5R-.RO-5-', build: 'R.R.R.R.R.R.R.R.', brk: 'R-------5-------' },
    },
    pulse: {
      about: 'half time and dark: a heavy kick, a snare on three, sixteenth hats, toms in the fills',
      snare: 'snare', fill: 'tom', swing: 0, kickTone: 0.85,
      kick:  { light: 'x.........x.....', full: 'x.....x...x..x..', build: 'x...x...x...x...', brk: '' },
      snr:   { light: '........x.......', full: '........x.......', build: '........x.......', brk: '' },
      hat:   { light: 'x.x.x.x.x.x.x.x.', full: 'xxxXxxxXxxxXxxxX', build: 'xxxxxxxxxxxxxxxx', brk: '' },
      ohat:  { light: '', full: '', build: '', brk: '' },
      perc:  { light: '', full: '', build: '', brk: 'x.......x.......' },
      bass:  { light: 'R-R-....R-..R-..', full: 'R-R-R-R-R-R-5-R-', build: 'RRRRRRRRRRRRRRRR', brk: 'R---------------' },
    },
    drive: {
      about: 'four on the floor: offbeat open hats, claps on two and four, an offbeat bass',
      snare: 'clap', fill: 'snare', swing: 0, kickTone: 1.05,
      kick:  { light: 'x...x...x...x...', full: 'x...x...x...x...', build: 'x...x...x...x...', brk: '' },
      snr:   { light: '', full: '....x.......x...', build: '....x.......x...', brk: '' },
      hat:   { light: 'x.x.x.x.x.x.x.x.', full: 'xxxxxxxxxxxxxxxx', build: 'xxxxxxxxxxxxxxxx', brk: '' },
      ohat:  { light: '..x...x...x...x.', full: '..x...x...x...x.', build: '', brk: '' },
      perc:  { light: '', full: '...x.......x....', build: '', brk: 'x...x...x...x...' },
      bass:  { light: '..R...R...R...R.', full: '..R.R.R.O.R.R.5.', build: 'R.R.R.R.R.R.R.R.', brk: 'R-------5-------' },
    },
  };
  /**
   * What each section plays: the density of its patterns, and levels 0…1 (0: the part is out) — `cut` is the pad's filter
   * (× the mood's cutoff; a pair climbs over the section), `lead` the motif ('hint' its first bar only), `arp` arpeggio steps.
   */
  // prettier-ignore
  const SECTIONS = {
    intro:     { about: 'the pad and a hint of the motif, a shaker; no kick, no bass', dens: 'light', pad: 0.85, cut: 0.6, kick: 0, snr: 0, hat: 0, ohat: 0, perc: 0.7, bass: 0, lead: 'hint', arp: 0 },
    verse:     { about: 'the groove at rest: kick, backbeat, bass, the motif stated and answered', dens: 'light', pad: 0.95, cut: 0.85, kick: 0.8, snr: 0.75, hat: 0.8, ohat: 0.8, perc: 0.8, bass: 0.85, lead: 1, arp: 0 },
    build:     { about: 'the filter opens, the hats double, a snare roll and a riser over its last bar', dens: 'build', pad: 1, cut: [0.8, 1.35], kick: 0.9, snr: 0.7, hat: 0.9, ohat: 0, perc: 0.8, bass: 0.9, lead: 0, arp: 0.8 },
    drop:      { about: 'everything: a crash on its first beat, the full groove, the motif an octave up, doubled', dens: 'full', pad: 1.1, cut: 1.4, kick: 1, snr: 1, hat: 1, ohat: 1, perc: 1, bass: 1, lead: 1.15, arp: 1 },
    breakdown: { about: 'the drums fall away and the pad is filtered down, then opens again; the motif far off', dens: 'brk', pad: 0.95, cut: [0.4, 0.95], kick: 0, snr: 0, hat: 0, ohat: 0, perc: 0.6, bass: 0.6, lead: 0.75, arp: 0 },
    outro:     { about: 'the groove thins: a kick on one, the motif once more, the pad settles', dens: 'light', pad: 0.9, cut: 0.7, kick: 0.6, snr: 0.4, hat: 0.5, ohat: 0, perc: 0.6, bass: 0.7, lead: 0.85, arp: 0 },
  };
  /** A loop's last section turns back into its first: as dense as the verse (no drop in level at the seam). */
  const TURNAROUND = Object.assign({}, SECTIONS.verse, { about: "a loop's last section: the verse's density, a fill back into bar one" });
  /** The motif's rhythms, two bars of eighths: x a note, - holds it, . rest. */
  const RHYTHMS = ['x.x.x-..x-x.x---', 'x--.x.x.x.x-----', '..x.x.x-x.x.x---', 'x.xx.-x.x-------', 'x-x-x.x.x---x---', '.x.xx-..x-.xx---'];
  /** Gains of the parts before the section's level (the music bus then takes mix.music and the duck). */
  const GAIN = { kick: 0.8, clap: 0.34, snare: 0.3, rim: 0.22, hat: 0.11, ohat: 0.1, perc: 0.13, tom: 0.34, crash: 0.2, bass: 0.42, lead: 0.3, arp: 0.6 };

  function lev(a, b) {
    const m = a.length,
      n = b.length,
      d = Array.from({ length: m + 1 }, (_, i) => [i].concat(new Array(n).fill(0)));
    for (let j = 1; j <= n; j++) d[0][j] = j;
    for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[m][n];
  }
  const mean = (k, names) => {
    const low = String(k).toLowerCase(),
      hit = names.map(n => [n, lev(low, n.toLowerCase())]).filter(x => x[1] <= 2).sort((a, b) => a[1] - b[1])[0];
    return hit ? ` — did you mean '${hit[0]}'?` : '';
  };

  /**
   * Does the video arrange its score, and how? meta: the page's //@ keys (meta.music parsed), video: the definition →
   * { cfg, problems }: cfg null (the classic score) or { feel, drums, bass, motif, sections }.
   */
  function read(meta, video) {
    const problems = [],
      bad = p => problems.push(p),
      mm = (meta && isObj(meta.music) && meta.music) || {},
      vm = video && isObj(video.music) ? video.music : {},
      spec = vm.arrange;
    let on = mm.arrange === 'on';
    if (mm.arrange != null && !['on', 'off'].includes(mm.arrange)) bad(`//@music arrange=${mm.arrange}: on or off`);
    if (mm.arrange === 'off') on = false;
    let o = {};
    if (spec === true || spec === 'on') on = true;
    else if (spec === false || spec === 'off') on = false;
    else if (isObj(spec)) {
      on = true;
      o = spec;
    } else if (spec != null) bad(`music.arrange: true, false or { feel, drums, bass, motif, sections } — got ${quote(spec)}`);
    if (!on) return { cfg: null, problems };
    if (vm.form != null && vm.form !== false && o.sections != null) bad('music.arrange.sections and music.form both write the sections — keep one (the arrangement follows a form when there is one)');
    for (const k of Object.keys(o)) if (!KEYS.includes(k)) bad(`music.arrange: no key '${k}'${mean(k, KEYS)} (it takes ${KEYS.join(', ')})`);
    const cfg = { feel: null, drums: 1, bass: true, motif: true, seed: 0, sections: 'auto' };
    if (o.feel != null) {
      if (FEELS[o.feel]) cfg.feel = o.feel;
      else bad(`music.arrange.feel: no feel ${quote(o.feel)}${typeof o.feel === 'string' ? mean(o.feel, Object.keys(FEELS)) : ''} (the feels: ${Object.keys(FEELS).join(', ')})`);
    }
    if (o.drums != null) {
      if (o.drums === false) cfg.drums = 0;
      else if (o.drums === true) cfg.drums = 1;
      else if (num(o.drums) && o.drums >= 0 && o.drums <= 2) cfg.drums = o.drums;
      else bad(`music.arrange.drums: the kit's level 0…2 (1 as written, 0 or false: no drums) — got ${quote(o.drums)}`);
    }
    if (o.bass != null) {
      if (typeof o.bass === 'boolean') cfg.bass = o.bass;
      else bad(`music.arrange.bass: true or false — got ${quote(o.bass)}`);
    }
    if (o.motif != null) {
      if (typeof o.motif === 'boolean') cfg.motif = o.motif;
      else if (Number.isInteger(o.motif)) cfg.seed = o.motif;
      else bad(`music.arrange.motif: true, false or a whole number (another motif) — got ${quote(o.motif)}`);
    }
    if (o.sections != null) {
      if (o.sections === 'auto') cfg.sections = 'auto';
      else if (Array.isArray(o.sections) && o.sections.length) {
        o.sections.forEach((row, n) => {
          const p = `music.arrange.sections[${n}]`;
          if (!Array.isArray(row) || row.length !== 2) bad(`${p}: a row is [time, section] — e.g. ['3:0', 'drop'] — got ${quote(row)}`);
          else if (!NAMES.includes(row[1])) bad(`${p}[1]: no section ${quote(row[1])}${typeof row[1] === 'string' ? mean(row[1], NAMES) : ''} (the sections: ${NAMES.join(', ')})`);
        });
        cfg.sections = o.sections;
      } else bad(`music.arrange.sections: 'auto' or rows [[time, section], …] — got ${quote(o.sections)}`);
    }
    return { cfg, problems };
  }

  /**
   * The automatic sections over n bars → [[bar, name], …] (pure). peak: the bar the drop should start on (null: two thirds
   * in). A loop opens on its verse and ends on a turnaround ('outro' played at the verse's density).
   */
  function auto(n, o = {}) {
    const loop = !!o.loop;
    if (n < 4) return [[0, 'verse']];
    const intro = loop ? 0 : n >= 12 ? 2 : 1,
      outro = n >= 12 ? 2 : 1,
      build = n >= 8 ? 2 : 1;
    let drop = Math.min(8, Math.max(2, Math.round(n * 0.25)));
    const firstDrop = intro + 1 + build; // at least one bar of verse
    const lastDrop = n - outro - drop;
    let d = o.peak == null ? Math.round(n * 0.6) : Math.round(o.peak);
    if (lastDrop < firstDrop) {
      // a short score: verse, build, drop, outro squeezed
      drop = Math.max(1, n - outro - firstDrop);
      d = firstDrop;
    } else d = clamp(d, firstDrop, lastDrop);
    const rows = [];
    if (intro) rows.push([0, 'intro']);
    fill(intro, d - build, rows); // before the main build: verses, and in a long video a first, shorter drop
    rows.push([d - build, 'build'], [d, 'drop']);
    const end = d + drop, // after the main drop: a breakdown when there is room, a last drop after a long one
      room = n - outro - end;
    if (room >= 6) rows.push([end, 'breakdown'], [end + 2, 'build'], [end + 3, 'drop']);
    else if (room >= 2) rows.push([end, 'breakdown']);
    else if (room === 1) rows.push([end, 'verse']);
    rows.push([n - outro, 'outro']);
    const out = [];
    for (const r of rows) {
      if (r[0] >= n) continue;
      if (out.length && out[out.length - 1][0] >= r[0]) out[out.length - 1] = r;
      else if (!out.length || out[out.length - 1][1] !== r[1]) out.push(r);
    }
    return out;
  }
  /** The bars a…b−1 before the main build: a verse, or (long) verse · build · a short drop · … (bars → rows). */
  function fill(a, b, rows) {
    const len = b - a;
    if (len <= 0) return;
    if (len <= 9) rows.push([a, 'verse']);
    else if (len <= 13) rows.push([a, 'verse'], [b - 3, 'breakdown']); // a long verse opens into a filtered breakdown before the build
    else {
      rows.push([a, 'verse'], [a + 5, 'build'], [a + 6, 'drop']);
      fill(a + 10, b, rows);
    }
  }

  /** A mulberry32 stream from an integer seed: 0…1, the same sequence on every machine. */
  function stream(seed) {
    let s = seed >>> 0 || 1;
    return () => {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /** The motif from a seed: { rhythm, steps } — steps are scale steps above the chord's root, one per note (pure). */
  function motif(seed) {
    const r = stream(seed);
    const rhythm = RHYTHMS[Math.floor(r() * RHYTHMS.length)],
      onsets = [];
    for (let k = 0; k < rhythm.length; k++) if (rhythm[k] === 'x') onsets.push(k);
    const steps = [];
    let p = r() < 0.5 ? 2 : 4; // open on the third or the fifth
    for (let k = 0; k < onsets.length; k++) {
      if (k === onsets.length - 1) p = r() < 0.7 ? 0 : 7; // land home: the root (or its octave)
      else if (k) {
        const moves = p >= 6 ? [-1, -2, -1, 1] : p <= 0 ? [1, 2, 1, 3] : [-1, 1, 2, -2, 1, -1];
        p += moves[Math.floor(r() * moves.length)];
      }
      steps.push(p);
    }
    const lengths = onsets.map((k, j) => {
      let e = k + 1;
      while (e < rhythm.length && rhythm[e] === '-') e++;
      return e - k;
    });
    return { rhythm, onsets, lengths, steps };
  }

  /** Steps of a 16-step pattern → [{ step, accent, len }] (len: steps a bass note holds). */
  function hits(pat) {
    const out = [];
    if (!pat) return out;
    for (let k = 0; k < pat.length; k++) {
      const c = pat[k];
      if (c === '.' || c === '-') continue;
      let e = k + 1;
      while (e < pat.length && pat[e] === '-') e++;
      out.push({ step: k, ch: c, accent: c === 'X', len: e - k });
    }
    return out;
  }

  /**
   * The arranged score as data (pure). ctx: { bars, beat, key, seed, loop, mood, cfg (read()'s), music (bar → the mood
   * preset of the scene it starts in: scale, chord, pad, cutoff, lfo, attack, wave, reverb, arp, arpOn, subOn), SCALES,
   * CHORDS, degree, peak (the drop's bar, or null), form (musicform sections or null), rows ([[bar, name]] written) }
   * → { events, chords: [{ t, notes, d, section }], sections: [{ name, bar, endBar, t, end }], feel, motif }.
   */
  function compose(ctx) {
    const { bars, beat, key, SCALES, CHORDS, degree } = ctx,
      cfg = ctx.cfg || { feel: null, drums: 1, bass: true, motif: true, seed: 0, sections: 'auto' },
      bar = beat * 4,
      step = beat / 4,
      A = MOOD_ARR[ctx.mood] || MOOD_ARR.wonder,
      feelName = cfg.feel || A.feel,
      F = FEELS[feelName],
      r = stream((ctx.seed ^ 0x51ab) >>> 0),
      M0 = motif(((ctx.seed >>> 0) * 31 + 7 + (cfg.seed || 0) * 977) >>> 0);
    // ── sections ──
    let rows;
    if (ctx.form && ctx.form.length) {
      rows = ctx.form.map(s => [s.bar, s.name === 'landing' ? 'outro' : s.name]);
      if (rows[0][0] > 0) rows.unshift([0, 'verse']);
    } else if (ctx.rows && ctx.rows.length) {
      rows = ctx.rows.slice().sort((a, b) => a[0] - b[0]);
      if (rows[0][0] > 0) rows.unshift([0, ctx.loop ? 'verse' : 'intro']);
    } else rows = auto(bars, { loop: ctx.loop, peak: ctx.peak });
    const sections = rows
      .filter((x, k) => x[0] < bars && (!k || x[0] > rows[k - 1][0]))
      .map((x, k, all) => {
        const endBar = k + 1 < all.length ? all[k + 1][0] : bars;
        return { name: x[1], bar: x[0], endBar, t: +(x[0] * bar).toFixed(6), end: +(endBar * bar).toFixed(6) };
      });
    const secAt = b => sections.find(s => b >= s.bar && b < s.endBar) || sections[sections.length - 1];
    const ev = [],
      chords = [];
    let centre = 63;
    const drums = cfg.drums,
      push = e => ev.push(e),
      hum = () => (r() - 0.5) * 0.008; // a few milliseconds of hand
    for (let b = 0; b < bars; b++) {
      const t = b * bar,
        sec = secAt(b),
        last = b === sec.endBar - 1,
        roll = last && sec.name === 'build', // the build's last bar: a snare roll and a riser into what follows
        lastSection = sec === sections[sections.length - 1],
        next = sections[sections.indexOf(sec) + 1] || (ctx.loop ? sections[0] : null),
        L = ctx.loop && lastSection && sec.name === 'outro' ? TURNAROUND : SECTIONS[sec.name],
        u = (b - sec.bar + 0.5) / Math.max(1, sec.endBar - sec.bar),
        lv = x => (Array.isArray(x) ? lerp(x[0], x[1], u) : x),
        M = ctx.music(b),
        sc = SCALES[M.scale] || SCALES.major;
      // the chord: the section's progression from its head; the video's last bar resolves (a loop's turns back: V → I at the seam)
      const prog = sec.name === 'drop' || sec.name === 'breakdown' ? A.prog[1] : A.prog[0];
      let deg = prog[(b - sec.bar) % prog.length];
      if (b === bars - 1 && bars > 1) deg = ctx.loop ? (deg === 5 || deg === 4 ? deg : 5) : 1;
      const d = deg - 1,
        rootPc = (((key + degree(sc, d)) % 12) + 12) % 12;
      const shape = CHORDS[M.chord] || CHORDS.triad;
      const upper = shape.map(o => {
        let m = 60 + ((((key + degree(sc, d + o)) % 12) + 12) % 12);
        while (m < centre - 6) m += 12;
        while (m >= centre + 6) m -= 12;
        return m;
      });
      const notes = [...new Set([48 + rootPc - (rootPc > 6 ? 12 : 0), ...upper])].sort((x, y) => x - y);
      centre = lerp(centre, upper.reduce((s, m) => s + m, 0) / upper.length, 0.5);
      chords.push({ t, notes, d, deg, section: sec.name });
      push({ type: 'pad', t, dur: bar, notes, gain: M.pad * 0.8 * L.pad, cutoff: M.cutoff * lv(L.cut), lfo: M.lfo, attack: Math.min(M.attack, bar * 0.6), release: !ctx.loop && b === bars - 1 ? 2.2 : Math.min(1.6, bar * 0.7), wave: M.wave, rev: M.reverb, section: sec.name });
      const dens = L.dens,
        at = (k, swing) => t + k * step + (k % 2 && swing ? swing * step : 0);
      // ── the kit ──
      if (drums > 0) {
        const kg = drums,
          fillHere = last && next && next !== sec && !roll && b > 0; // the last beat before a new section
        const part = (name, voice, level, pat) => {
          if (!(level > 0) || !pat) return;
          for (const h of hits(pat)) {
            if ((fillHere || roll) && h.step >= (roll ? 0 : 12) && (name === 'snr' || name === 'perc')) continue; // the fill takes its place
            const g = GAIN[voice] * level * kg * (h.accent ? 1.25 : 1) * lerp(0.82, 1, r());
            push({ type: 'drum', part: voice, t: +Math.max(0, at(h.step, F.swing) + (voice === 'kick' ? 0 : hum())).toFixed(6), gain: +g.toFixed(4), pan: voice === 'hat' || voice === 'ohat' ? 0.22 : voice === 'perc' ? -0.28 : 0, tone: voice === 'kick' ? F.kickTone : 1 });
          }
        };
        part('kick', 'kick', L.kick, F.kick[dens]);
        part('snr', F.snare, L.snr, F.snr[dens]);
        part('hat', 'hat', L.hat, F.hat[dens]);
        part('ohat', 'ohat', L.ohat, F.ohat[dens]);
        part('perc', 'perc', L.perc, F.perc[dens]);
        if (fillHere && next.name !== 'breakdown') {
          // a fill on the last beat: four sixteenths rising (toms fall in pitch)
          for (let k = 0; k < 4; k++)
            push({ type: 'drum', part: F.fill, t: +at(12 + k, 0).toFixed(6), gain: +(GAIN[F.fill] * kg * lerp(0.55, 1, k / 3)).toFixed(4), pan: F.fill === 'tom' ? lerp(-0.3, 0.3, k / 3) : 0, tone: F.fill === 'tom' ? lerp(1.25, 0.8, k / 3) : 1 });
        }
        if (roll) {
          // the build's last bar: a snare roll that thickens (eighths, then sixteenths) and swells into the drop
          for (let k = 0; k < STEPS; k++) {
            if (k < 8 && k % 2) continue;
            push({ type: 'drum', part: F.fill === 'tom' ? 'snare' : F.fill, t: +at(k, 0).toFixed(6), gain: +(GAIN.snare * kg * lerp(0.35, 1.1, k / 15)).toFixed(4), pan: 0, tone: 1 });
          }
        }
        if (b === sec.bar && (sec.name === 'drop' || (sec.name === 'verse' && b > 0 && sections[sections.indexOf(sec) - 1] && sections[sections.indexOf(sec) - 1].name !== 'intro')))
          push({ type: 'drum', part: 'crash', t, gain: +(GAIN.crash * kg * (sec.name === 'drop' ? 1 : 0.6)).toFixed(4), pan: 0, tone: 1 });
      }
      // ── the bass ──
      if (cfg.bass && M.subOn !== false && L.bass > 0) {
        let n0 = 36 + rootPc;
        if (n0 > 45) n0 -= 12;
        const third = 36 + (((key + degree(sc, d + 2)) % 12) + 12) % 12;
        for (const h of hits(F.bass[dens])) {
          const n = h.ch === '5' ? n0 + 7 : h.ch === 'O' ? n0 + 12 : h.ch === '3' ? (third < n0 ? third + 12 : third) : n0;
          push({ type: 'bass', t: +at(h.step, F.swing).toFixed(6), dur: +(h.len * step * 0.92).toFixed(6), note: n, gain: +(GAIN.bass * L.bass * lerp(0.88, 1, r())).toFixed(4), cutoff: sec.name === 'breakdown' ? 380 : sec.name === 'drop' ? 900 : 650 });
        }
      }
      // ── the motif ──
      const phraseBar = (b - sec.bar) % 4;
      if (cfg.motif && L.lead && (L.lead === 'hint' ? b === sec.bar : phraseBar < 2 || (sec.name === 'drop' || sec.name === 'verse') && phraseBar < 4)) {
        const half = phraseBar % 2, // which bar of the two-bar motif
          answer = phraseBar >= 2; // bars 3–4 of a phrase answer the statement: it ends on the third, not home
        const lvl = L.lead === 'hint' ? 0.55 : L.lead;
        M0.onsets.forEach((k, j) => {
          if (Math.floor(k / 8) !== half) return;
          if (L.lead === 'hint' && j > 3) return;
          let s = M0.steps[j];
          if (answer && j === M0.steps.length - 1) s = 2;
          let m = 60 + key + degree(sc, d + s);
          while (m < 67) m += 12;
          while (m > 86) m -= 12;
          const up = sec.name === 'drop' ? 12 : 0,
            tt = t + (k % 8) * 2 * step,
            dur = M0.lengths[j] * 2 * step;
          const base = { type: 'lead', t: +tt.toFixed(6), dur: +dur.toFixed(6), gain: +(GAIN.lead * lvl * (k % 4 === 0 ? 1 : 0.85)).toFixed(4), pan: 0.12, bright: sec.name === 'breakdown' ? 0.25 : sec.name === 'drop' ? 0.9 : 0.6, rev: M.reverb * 0.8, delay: 0.25 };
          push(Object.assign({}, base, { note: m + up }));
          if (up) push(Object.assign({}, base, { note: m, gain: +(base.gain * 0.5).toFixed(4), pan: -0.12 }));
        });
      }
      // ── the arpeggio (build and drop) ──
      if (M.arpOn && L.arp > 0) {
        const pool = upper
            .slice()
            .sort((x, y) => x - y)
            .concat(upper[0] + 12),
          n = pool.length,
          rate = sec.name === 'build' && last ? 4 : 2;
        for (let s = 0; s < 4 * rate; s++) {
          if (r() > 0.85) continue;
          push({ type: 'arp', t: +(t + (s * beat) / rate).toFixed(6), note: pool[s % n] + 12, gain: +(GAIN.arp * (M.arp ? M.arp.gain : 0.6) * L.arp * (s % rate === 0 ? 1 : 0.7)).toFixed(4), dur: (beat / rate) * 2.2, pan: s % 2 ? 0.3 : -0.3, bright: 0.7, rev: M.reverb * 0.6, delay: 0.2 });
        }
      }
      // ── transitions: a riser over the build's last bar ──
      if (roll && next) push({ type: 'riser', t: +t.toFixed(6), dur: +bar.toFixed(6), note: notes[0] + 12, gain: 0.22, rev: 0.4 });
    }
    return { events: ev, chords, sections, feel: feelName, motif: M0 };
  }

  /** The bar the drop should start on: the tension curve's peak (or the director's most intense scene), as a bar index. */
  function peakBar(n, bar, level) {
    if (typeof level !== 'function') return null;
    let best = -Infinity,
      at = null;
    for (let b = 0; b < n; b++) {
      const v = level(b * bar + bar / 2);
      if (v > best + 1e-9) (best = v), (at = b);
    }
    return at;
  }

  const api = { read, auto, motif, hits, compose, peakBar, FEELS, SECTIONS, MOOD_ARR, NAMES, GAIN, RHYTHMS };
  const def = R.extend({
    id: 'arrange',
    order: 61,
    about:
      "the score arranged — `//@music … arrange=on` (or `music: { arrange: { feel, drums, bass, motif, sections } }`): sections on bar lines (intro verse build drop breakdown outro; the drop on the tension peak), a chord progression per mood, a quiet synthesised groove with fills, a snare roll, a riser and a crash, a bass line and a two-bar motif that returns; a //@loop on video's arrangement turns back into its first bar (V → I at the seam)",
    keys: { meta: ['music'] },
    validate(video, env) {
      const meta = (env && env.meta) || root.__PAGE_META__ || root.__VIDEO_META__ || {};
      const got = read(meta, video);
      if (got.cfg && meta.music && meta.music.file) got.problems.push('//@music file= replaces the generative score, so there is nothing to arrange — remove arrange=on (or the file)');
      return got.problems;
    },
    catalog: [
      {
        title: 'Arranged score (`//@music … arrange=on`, or `music: { arrange: { … } }` next to `scenes`)',
        columns: ['section', 'what it plays'],
        rows: NAMES.map(n => [n, SECTIONS[n].about]),
      },
      {
        title: 'Feels (`music: { arrange: { feel } }`; default from the mood: dreamy calm → float, playful upbeat → bounce, wonder → glow, tense → pulse, tech → drive)',
        columns: ['feel', 'what it plays'],
        rows: Object.keys(FEELS).map(n => [n, FEELS[n].about]),
      },
    ],
  });
  for (const k of Object.keys(api)) if (!(k in def)) def[k] = api[k];
  R.arrange = def;
})(typeof window !== 'undefined' ? window : globalThis);
