/* modules/edit.js — the director's eye: coverage (two angles of one scene and an edit between them), punch-ins and jump
 * cuts on the stressed words, B-roll inserts — an edit INSIDE a scene, written as data, timed by the narration's words */
/**
 * A scene is one shot until it says otherwise. Three scene keys cut it up the way an editor would, each a pure function of
 * the scene's time and its words (the narration manifest's timings), so every render cuts on the same frame:
 *
 *   coverage: ['front', '3/4']                                  two (to four) angles of the scene; the edit cuts between them
 *   coverage: { angles: ['wide', 'close'], cut: 'auto' | ['@word', 3.2, …], min: 1.5, max: 4.5 }
 *             cut 'auto' (the default): on the phrases — in the pause before a phrase, never a shot under `min` seconds;
 *             a shot longer than `max` is split again on a stressed word. The shots take the angles in turn (the first
 *             angle opens the scene). An angle is
 *               //@style realistic   a view ('front' '3/4' '3/4 broad' 'profile', degrees) or a size ('wide' 'full' 'medium'
 *                                    'close' 'portrait' 'headshot'), or { angle, size, lens, height } — the shot's own camera
 *                                    with those changed (the 3D camera stands elsewhere: a real second angle)
 *               any other style      'wide' (as authored), 'medium' (1.3×), 'close' (1.6×) about the figure, or
 *                                    { zoom: 1…3, on: 'figure' | a label's text | { block: n } | [x, y] }
 *   punch: 'auto' | ['@word', 3.2, …] | { at: 'auto' | […], zoom: 1.2, hold: 'phrase' | seconds, on: 'figure', gap: 2, max }
 *             a punch-in: a jump cut ~1.2× closer on a stressed word, held to the end of its phrase (0.6–2.5 s), then a jump
 *             back out. 'auto' picks the words: *starred* words first, then the words the voice stresses (Reel.kinetic.
 *             stressOf on the narration audio), then long content words — at least `gap` seconds apart, at most one per
 *             3.5 s of the scene. Two punches held into each other step in deeper. Realistic: the 3D lens gets longer
 *             (the camera stays put); other styles: the 2D camera zooms about `on`. The title and the captions stay put.
 *   insert: { at: '@word', dur: 1.2, block | object (+ label) | shot }  (or a list)
 *             a B-roll cutaway inside the scene: from `at` for `dur` seconds (or `to`) the world is the insert — a block on
 *             the scene's own background (a library `object` is a figure block), or, in a realistic video, another `shot`
 *             (a sentence or an object, as a scene's) — while the narration, the title and the captions carry on.
 *
 * Every cut lands on a whole frame of the scene's own time; a cut is never smeared by the camera's motion blur. A scene
 * that writes none of these keys is untouched: nothing is installed and every frame paints as before.
 *
 *   Reel.edit.plan(i)        → { shots: [{ from, to, angle, label }], punches: [{ t, end, zoom, word }], inserts: [{ from, to,
 *                              kind, label }], cuts: [{ t, kind }] } in scene-local seconds (null: the scene has no edit)
 *   Reel.edit.at(i, local)   → null | { angle (index or null), spec (the angle as written), zoom (the punch, 1 without),
 *                              insert (index or null), id (changes exactly at every cut) }
 *   Reel.edit.cuts()         → [{ t (global), scene, kind: 'angle' | 'punch' | 'out' | 'insert' | 'back' }]
 *   Reel.edit.describe(i)    → one line in words ('' without an edit) — `reely storyboard` prints it
 * The pure parts (tests/unit/edit.test.js): autoPunches(words, dur, o), autoCuts(words, dur, o), phraseEnd(words, k).
 */
(function (root) {
  'use strict';
  const R = root.Reel;
  const quote = v => JSON.stringify(v),
    num = v => typeof v === 'number' && isFinite(v),
    plainObject = v => !!v && typeof v === 'object' && !Array.isArray(v),
    clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  const KEYS = { punch: ['at', 'zoom', 'hold', 'on', 'gap', 'max'], coverage: ['angles', 'cut', 'min', 'max'], insert: ['at', 'dur', 'to', 'block', 'object', 'label', 'shot'] };
  const PUNCH = { zoom: 1.2, gap: 2, hold: 'phrase', holdMin: 0.6, holdMax: 2.5, start: 0.6, tail: 0.8, per: 3.5, lead: 0.04, deep: 0.6, top: 1.6 };
  const COVER = { min: 1.5, max: 4.5, pause: 0.18, before: 0.1 };
  const INSERT = { dur: 1.2, first: 0.2, tail: 0.1 };
  const SLIVER = 0.4; // the shortest piece of a shot an edit may leave between two of its cuts
  // the 2D angles (a zoom about the figure) and what a realistic angle may name (read from Reel.real when it is loaded)
  const FLAT = { wide: 1, full: 1, medium: 1.3, close: 1.6 };
  const VIEWS3D = ['front', '3/4', 'three-quarter', '3/4 short', '3/4 broad', 'profile'],
    SIZES3D = ['wide', 'full', 'medium', 'close', 'macro', 'portrait', 'headshot'],
    ANGLE3D_KEYS = ['angle', 'size', 'lens', 'height'],
    HEIGHTS3D = ['low', 'eye', 'high', 'top'],
    ANGLE2D_KEYS = ['zoom', 'on'];
  const STOPWORDS = new Set(
    'the a an and or but of to in on at for with from by is are was were be been being it its this that these those as so than then there their they them we you your our he she his her i my me not no do does did have has had will would can could just very also into over under about after before when where which what who why how more most some any all each every only even still really'.split(
      ' ',
    ),
  );
  const SENTENCE = /[.!?…]["'”’)\]]*$/,
    CLAUSE = /[.!?…,;:—–]["'”’)\]]*$/;

  // ── words → the edit (pure) ──────────────────────────────────────────────
  const bare = w => String(w).replace(/\*/g, '');
  const keyOf = w =>
    bare(w)
      .toLowerCase()
      .replace(/[^\p{L}\p{N}']/gu, '');
  /** Words with the say's *stars* read off: [{ w, t0, t1, em }] (a starred phrase marks every word inside it). */
  function starred(words) {
    let on = false;
    return words.map(x => {
      let s = String(x.w),
        em = on;
      if (s[0] === '*') {
        em = on = true;
        s = s.slice(1);
      }
      if (/\*[^\w*]*$/.test(s)) on = false;
      return { w: x.w, t0: x.t0, t1: x.t1, em, stress: !!x.stress };
    });
  }
  /** The end of the phrase that word k is in: the words after it that follow within 0.25 s, up to a clause's end. */
  function phraseEnd(words, k) {
    let j = k;
    while (j + 1 < words.length && words[j + 1].t0 - words[j].t1 < 0.25 && !CLAUSE.test(bare(words[j].w))) j++;
    return words[j].t1;
  }
  /**
   * The punches 'auto' picks: [{ k (the word), t, end, word }] in time order. words: [{ w, t0, t1, em, stress }] scene-local;
   * o: { zoom, gap, hold, max }. Starred words first, then stressed ones, then long content words (6+ letters); none in
   * the scene's first 0.6 s (the cut into it) or its last 0.8 s; at least `gap` apart; at most one per 3.5 s.
   */
  function autoPunches(words, dur, o = {}) {
    const gap = o.gap == null ? PUNCH.gap : o.gap,
      max = o.max == null ? Math.floor(dur / PUNCH.per) : o.max;
    if (!(max > 0) || !words.length) return [];
    const cands = [];
    words.forEach((w, k) => {
      const key = keyOf(w.w),
        long = key.replace(/'/g, '').length >= 6 && !STOPWORDS.has(key),
        pri = w.em ? 3 : w.stress ? 2 : long ? 1 : 0;
      if (pri && !w.off) cands.push({ k, t: Math.max(0, w.t0 - PUNCH.lead), pri, len: key.length });
    });
    cands.sort((a, b) => b.pri - a.pri || b.len - a.len || a.t - b.t);
    const got = [];
    for (const c of cands) {
      if (got.length >= max) break;
      if (c.t < PUNCH.start || c.t > dur - PUNCH.tail) continue;
      if (got.some(g => Math.abs(g.t - c.t) < gap - 1e-9)) continue;
      got.push(c);
    }
    got.sort((a, b) => a.t - b.t);
    return holds(words, dur, got, o.hold);
  }
  /** Each punch's end: its phrase's end (or `hold` seconds), 0.6–2.5 s, never past the next punch or the scene's end. */
  function holds(words, dur, list, hold) {
    return list.map((p, n) => {
      let end;
      if (num(hold)) end = p.t + hold;
      else if (p.k != null && words[p.k]) end = clamp(phraseEnd(words, p.k) + 0.12, p.t + PUNCH.holdMin, p.t + PUNCH.holdMax);
      else end = p.t + 1.2;
      const next = list[n + 1];
      if (next) end = Math.min(end, next.t);
      end = Math.min(end, dur - 0.15);
      return { k: p.k, t: +p.t.toFixed(4), end: +Math.max(p.t + 0.1, end).toFixed(4), word: p.k != null && words[p.k] ? bare(words[p.k].w).replace(/[^\p{L}\p{N}'’-]+$/u, '') : null };
    });
  }
  /** The word a written punch time lands on (the first that starts at or after it, within a word's length), or null. */
  function wordAt(words, t) {
    for (let k = 0; k < words.length; k++) if (words[k].t0 >= t - 0.06 && words[k].t0 <= t + 0.6) return k;
    return null;
  }
  /**
   * The cuts 'auto' makes between the angles: scene-local seconds, in order. In the pause before each phrase (a gap of
   * 0.18 s or more, or after a clause's punctuation), keeping every shot at least `min` long (the last one 0.8 × min); a
   * shot longer than `max` is split again on its stressed word nearest its middle. Without words: equal shots of ~3 s.
   */
  function autoCuts(words, dur, o = {}) {
    const min = o.min == null ? COVER.min : o.min,
      max = o.max == null ? COVER.max : o.max,
      fits = (t, a, b) => t - a >= min - 1e-9 && b - t >= min * (b >= dur - 1e-9 ? 0.8 : 1) - 1e-9;
    if (!words.length) {
      const n = Math.max(2, Math.round(dur / 3));
      if (dur < 2 * min) return [];
      const step = dur / n,
        out = [];
      for (let k = 1; k < n; k++) if (step >= min * 0.8) out.push(+(k * step).toFixed(4));
      return out;
    }
    const phrase = [],
      stress = [];
    for (let k = 1; k < words.length; k++) {
      const gap = words[k].t0 - words[k - 1].t1,
        punct = CLAUSE.test(bare(words[k - 1].w));
      if (gap >= COVER.pause || punct) phrase.push(+(words[k].t0 - Math.min(COVER.before, Math.max(0, gap) / 2)).toFixed(4));
    }
    words.forEach(w => {
      if (w.em || w.stress) stress.push(+Math.max(0, w.t0 - PUNCH.lead).toFixed(4));
    });
    const cuts = [];
    let last = 0;
    for (const t of phrase)
      if (fits(t, last, dur)) {
        cuts.push(t);
        last = t;
      }
    // a shot that runs long is split on a stressed word (else a phrase start, else a word start) nearest its middle
    const starts = words.map(w => +Math.max(0, w.t0 - PUNCH.lead).toFixed(4));
    for (let guard = 0; guard < 32; guard++) {
      const bounds = [0].concat(cuts, [dur]);
      let did = false;
      for (let s = 0; s + 1 < bounds.length && !did; s++) {
        const a = bounds[s],
          b = bounds[s + 1];
        if (b - a <= max) continue;
        const mid = (a + b) / 2;
        for (const pool of [stress, phrase, starts]) {
          const ok = pool.filter(t => fits(t, a, b) && !cuts.includes(t)).sort((x, y) => Math.abs(x - mid) - Math.abs(y - mid) || x - y);
          if (ok.length) {
            cuts.push(ok[0]);
            cuts.sort((x, y) => x - y);
            did = true;
            break;
          }
        }
      }
      if (!did) break;
    }
    return cuts;
  }

  // ── the specs: read and checked (build time) and normalised (both) ───────
  function lev(a, b) {
    const m = a.length,
      n = b.length,
      d = Array.from({ length: m + 1 }, (_, i) => [i]);
    for (let j = 1; j <= n; j++) d[0][j] = j;
    for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[m][n];
  }
  function near(word, list) {
    const w = String(word).toLowerCase();
    let best = null,
      bd = Infinity;
    for (const c of list) {
      const d = lev(w, String(c).toLowerCase());
      if (d < bd) (bd = d), (best = c);
    }
    return best != null && bd <= Math.max(1, Math.min(2, Math.floor(w.length / 3))) ? ` — did you mean '${best}'?` : '';
  }
  function unknownKeys(o, keys, where, bad) {
    for (const k of Object.keys(o)) if (!keys.includes(k)) bad(`${where}: unknown key '${k}'${near(k, keys)} (it takes ${keys.join(', ')})`);
  }
  /** The punch spec as { at: 'auto' | [times], zoom, hold, on, gap, max }, or null. Problems go to bad(). */
  function readPunch(v, where, bad) {
    if (v == null || v === false) return null;
    let o;
    if (v === 'auto' || v === true) o = { at: 'auto' };
    else if (Array.isArray(v)) o = { at: v };
    else if (plainObject(v)) {
      unknownKeys(v, KEYS.punch, where, bad);
      o = Object.assign({}, v);
      if (o.at == null) o.at = 'auto';
    } else {
      bad(`${where}: 'auto' (the stressed words), a list of times ['@word', 3.2, …] or { at, zoom, hold, on, gap, max } — got ${quote(v)}`);
      return null;
    }
    if (o.at !== 'auto' && !(Array.isArray(o.at) && o.at.length && o.at.every(x => num(x) || typeof x === 'string')))
      bad(`${where}.at: 'auto' or a list of times (seconds or word anchors such as '@word') — got ${quote(o.at)}`);
    if (o.zoom != null && !(num(o.zoom) && o.zoom >= 1.05 && o.zoom <= 1.6)) bad(`${where}.zoom: how much closer the punch goes, 1.05…1.6 (default 1.2) — got ${quote(o.zoom)}`);
    if (o.hold != null && o.hold !== 'phrase' && !(num(o.hold) && o.hold >= 0.3 && o.hold <= 6))
      bad(`${where}.hold: 'phrase' (to the end of the word's phrase, the default) or seconds 0.3…6 — got ${quote(o.hold)}`);
    if (o.gap != null && !(num(o.gap) && o.gap >= 0.5 && o.gap <= 10)) bad(`${where}.gap: the fewest seconds between two automatic punches, 0.5…10 (default 2) — got ${quote(o.gap)}`);
    if (o.max != null && !(Number.isInteger(o.max) && o.max >= 1 && o.max <= 20)) bad(`${where}.max: how many automatic punches at most, a whole number 1…20 — got ${quote(o.max)}`);
    if (o.on != null) targetProblem(o.on, `${where}.on`, bad);
    return { at: o.at, zoom: o.zoom == null ? PUNCH.zoom : o.zoom, hold: o.hold == null ? PUNCH.hold : o.hold, on: o.on, gap: o.gap, max: o.max };
  }
  function targetProblem(t, where, bad) {
    if (typeof t === 'string' && t) return;
    if (Array.isArray(t) && t.length === 2 && t.every(num)) return;
    if (plainObject(t) && (t.block != null || t.kind != null || t.text != null)) return;
    bad(`${where}: a target — 'figure', a label's text, { block: n } or a point [x, y] — got ${quote(t)}`);
  }
  /** The coverage spec as { angles: [raw…], cut, min, max }, or null. three: the scene is a realistic shot. */
  function readCoverage(v, where, bad, three) {
    if (v == null || v === false) return null;
    let o;
    if (Array.isArray(v)) o = { angles: v };
    else if (plainObject(v)) {
      unknownKeys(v, KEYS.coverage, where, bad);
      o = Object.assign({}, v);
    } else {
      bad(`${where}: a list of angles ['front', '3/4'] or { angles, cut, min, max } — got ${quote(v)}`);
      return null;
    }
    if (!(Array.isArray(o.angles) && o.angles.length >= 2 && o.angles.length <= 4)) {
      bad(`${where}.angles: two to four angles of the scene${three ? " (a view 'front' '3/4' 'profile', a size 'medium' 'close', or { angle, size, lens, height })" : " ('wide' 'medium' 'close', or { zoom, on })"} — got ${quote(o.angles)}`);
      return null;
    }
    o.angles.forEach((a, n) => angleProblem(a, `${where}.angles[${n}]`, bad, three));
    if (o.cut != null && o.cut !== 'auto' && !(Array.isArray(o.cut) && o.cut.length && o.cut.every(x => num(x) || typeof x === 'string')))
      bad(`${where}.cut: 'auto' (on the phrases, the default) or a list of times ['@word', 3.2, …] — got ${quote(o.cut)}`);
    if (o.min != null && !(num(o.min) && o.min >= 0.8 && o.min <= 6)) bad(`${where}.min: the shortest shot 'auto' cuts, 0.8…6 s (default 1.5) — got ${quote(o.min)}`);
    if (o.max != null && !(num(o.max) && o.max >= 2 && o.max <= 20)) bad(`${where}.max: the longest shot before 'auto' cuts again, 2…20 s (default 4.5) — got ${quote(o.max)}`);
    if (o.min != null && o.max != null && num(o.min) && num(o.max) && o.max < 2 * o.min) bad(`${where}: max (${o.max} s) must be at least twice min (${o.min} s), or a long shot cannot be split`);
    return { angles: o.angles, cut: o.cut == null ? 'auto' : o.cut, min: o.min == null ? COVER.min : o.min, max: o.max == null ? COVER.max : o.max };
  }
  function views3d() {
    const V = R.real && R.real.VIEWS;
    return V ? Object.keys(V) : VIEWS3D;
  }
  function sizes3d() {
    const S = R.real && R.real.SIZES;
    return S ? Object.keys(S) : SIZES3D;
  }
  function angleProblem(a, where, bad, three) {
    if (three) {
      const views = views3d(),
        sizes = sizes3d();
      if (num(a)) return;
      if (typeof a === 'string') {
        if (!views.includes(a) && !sizes.includes(a)) bad(`${where}: no view or size ${quote(a)}${near(a, views.concat(sizes))} — a view (${views.join(', ')}), a size (${sizes.join(', ')}), degrees, or { angle, size, lens, height }`);
        return;
      }
      if (!plainObject(a)) return bad(`${where}: a view, a size, degrees or { angle, size, lens, height } — got ${quote(a)}`);
      unknownKeys(a, ANGLE3D_KEYS, where, bad);
      if (a.angle != null && !num(a.angle) && !views.includes(a.angle)) bad(`${where}.angle: degrees around the subject or a view (${views.join(', ')}) — got ${quote(a.angle)}`);
      if (a.size != null && !sizes.includes(a.size)) bad(`${where}.size: ${sizes.join(', ')} — got ${quote(a.size)}${typeof a.size === 'string' ? near(a.size, sizes) : ''}`);
      if (a.lens != null && !(num(a.lens) && a.lens >= 14 && a.lens <= 300)) bad(`${where}.lens: the focal length in mm, 14…300 — got ${quote(a.lens)}`);
      if (a.height != null && !(num(a.height) || HEIGHTS3D.includes(a.height))) bad(`${where}.height: ${HEIGHTS3D.join(', ')} or a number (× the subject's height) — got ${quote(a.height)}`);
      if (a.angle == null && a.size == null && a.lens == null && a.height == null) bad(`${where}: an angle changes the shot's camera — give it angle, size, lens or height`);
      return;
    }
    if (typeof a === 'string') {
      if (!(a in FLAT)) {
        const v3 = VIEWS3D.includes(a) ? ` — ${quote(a)} turns a 3D camera (//@style realistic); a 2D scene's angles are sizes` : near(a, Object.keys(FLAT));
        bad(`${where}: no angle ${quote(a)}${v3} (have: ${Object.keys(FLAT).join(', ')}, or { zoom, on })`);
      }
      return;
    }
    if (!plainObject(a)) return bad(`${where}: 'wide', 'medium', 'close' or { zoom, on } — got ${quote(a)}`);
    unknownKeys(a, ANGLE2D_KEYS, where, bad);
    if (!(num(a.zoom) && a.zoom >= 1 && a.zoom <= 3)) bad(`${where}.zoom: how much closer than the authored framing, 1…3 — got ${quote(a.zoom)}`);
    if (a.on != null) targetProblem(a.on, `${where}.on`, bad);
  }
  /** The inserts as [{ at, dur, to, block | object | shot, label }], or null. three: a realistic video (a shot is allowed). */
  function readInserts(v, where, bad, three) {
    if (v == null || v === false) return null;
    const list = Array.isArray(v) ? v : [v],
      out = [];
    list.forEach((x, n) => {
      const w = Array.isArray(v) ? `${where}[${n}]` : where;
      if (!plainObject(x)) return bad(`${w}: an insert is { at: '@word', dur: 1.2, block | object | shot } — got ${quote(x)}`);
      unknownKeys(x, KEYS.insert, w, bad);
      if (x.at == null || !(num(x.at) || typeof x.at === 'string')) bad(`${w}.at: when the cutaway starts — seconds into the scene or a word anchor ('@word') — got ${quote(x.at)}`);
      if (x.dur != null && x.to != null) bad(`${w}: dur and to both say when it ends — keep one`);
      if (x.dur != null && !(num(x.dur) && x.dur >= 0.4 && x.dur <= 8)) bad(`${w}.dur: seconds the cutaway lasts, 0.4…8 (default 1.2) — got ${quote(x.dur)}`);
      if (x.to != null && !(num(x.to) || typeof x.to === 'string')) bad(`${w}.to: when the cutaway ends — seconds or a word anchor — got ${quote(x.to)}`);
      const what = ['block', 'object', 'shot'].filter(k => x[k] != null);
      if (what.length !== 1) bad(`${w}: an insert shows one thing — a block: { type, … }, an object: 'sun' (with a label), or${three ? '' : ' (in a //@style realistic video)'} a shot — got ${what.length ? what.join(' and ') : 'none of them'}`);
      if (x.shot != null && !three) bad(`${w}.shot: a shot is a lit 3D picture of //@style realistic — in this style show a block (or an object)`);
      if (x.label != null && x.object == null) bad(`${w}.label: the label goes under an insert's object — a block carries its own labels`);
      if (x.object != null && !(typeof x.object === 'string' && R.objects && R.objects.has(x.object)))
        bad(`${w}.object: no object ${quote(x.object)} in the library${typeof x.object === 'string' && R.objects ? near(x.object, R.objects.names()) : ''} (have: ${R.objects ? R.objects.names().join(', ') : '?'})`);
      if (x.block != null) blockProblem(x.block, `${w}.block`, bad);
      out.push(x);
    });
    return out;
  }
  function blockProblem(b, where, bad) {
    if (!plainObject(b)) return bad(`${where}: a block spec { type: 'figure', … } — got ${quote(b)}`);
    const types = (R.blocks && R.blocks.types) || {},
      def = types[b.type];
    if (!def) return bad(`${where}.type: unknown block type ${quote(b.type)}${typeof b.type === 'string' ? near(b.type, Object.keys(types)) : ''} (have: ${Object.keys(types).join(', ')})`);
    if (b.type === 'kinetic') return bad(`${where}: kinetic type is the scene's own words — set it on the scene (kinetic: 'slam'), not in a cutaway`);
    if (b.slot != null && !['full', 'top', 'bottom', 'left', 'right'].includes(b.slot)) bad(`${where}.slot: full, top, bottom, left or right — got ${quote(b.slot)}`);
    if (def.check) def.check(b, m => bad(`${where}: ${m}`));
    const walk = (o, p) => {
      if (!o || typeof o !== 'object') return;
      for (const k of Object.keys(o)) {
        const v = o[k];
        if (k === 'object' && typeof v === 'string' && R.objects && !R.objects.has(v)) bad(`${p}: no object "${v}" in the library (have: ${R.objects.names().join(', ')})`);
        else if (v && typeof v === 'object') walk(v, `${p}.${k}`);
      }
    };
    walk(b, where);
  }

  // ── the plan of a scene (runtime and build time alike) ───────────────────
  const env = { video: null, three: false, voice: null };
  let PLANS = [],
    CUTS = null,
    ORIGINS = new Map();
  const videoOf = () => env.video || R._video || {};
  const defOf = i => {
    const v = videoOf(),
      sc = Array.isArray(v.scenes) ? v.scenes[i] : null;
    return sc && typeof sc === 'object' ? sc : null;
  };
  const uses = sc => !!sc && (sc.punch != null && sc.punch !== false || sc.coverage != null && sc.coverage !== false || sc.insert != null && sc.insert !== false);
  const isThree = () => {
    const st = R.internals && R.internals.baseStyle ? R.internals.baseStyle() : null;
    return !!st && st.id === 'realistic';
  };
  /** Scene i's words for the edit: scene-local, the stars read, the voice's stress marked when the page has the voice. */
  function wordsOf(i) {
    const ws = (R.sceneWords ? R.sceneWords(i) : []).map(w => ({ w: w.w, t0: w.t0, t1: w.t1 }));
    const voice = env.voice || root.__VOICE__;
    if (voice && ws.length && R.kinetic && R.kinetic.stressOf) {
      const st = R.kinetic.stressOf(ws, voice, R.SCENE_STARTS[i]);
      ws.forEach((w, k) => (w.stress = !!st[k]));
    }
    return starred(ws);
  }
  /** The plan of scene i, or null. Throws a problem line (the build reports it; a page fails the frame). */
  function planOf(i) {
    if (PLANS[i] !== undefined) return PLANS[i];
    const sc = defOf(i);
    if (!uses(sc)) return (PLANS[i] = null);
    const three = env.three || isThree(),
      where = `scene ${i + 1}`,
      problems = [],
      bad = m => problems.push(m),
      p = readPunch(sc.punch, `${where} punch`, bad),
      c = readCoverage(sc.coverage, `${where} coverage`, bad, three),
      ins = readInserts(sc.insert, `${where} insert`, bad, three);
    if (problems.length) throw new Error(problems[0]);
    const dur = R.SCENE_DURS[i],
      words = wordsOf(i),
      local = (spec, what) => {
        try {
          return R.timeOf(i, spec);
        } catch (e) {
          throw new Error(`${where} ${what}: ${String(e.message).replace(/^scene \d+: /, '')}`);
        }
      },
      plan = { scene: i, dur, shots: [], punches: [], inserts: [], cuts: [], spec: { punch: p, coverage: c } };
    // inserts first: the other edits give way to a cutaway
    if (ins) {
      ins.forEach((x, n) => {
        const w = ins.length > 1 ? `insert[${n}]` : 'insert',
          a = local(x.at, `${w}.at`),
          b = x.to != null ? local(x.to, `${w}.to`) : a + (x.dur == null ? INSERT.dur : x.dur);
        if (!(a >= INSERT.first - 1e-9)) throw new Error(`${where} ${w}.at: ${quote(x.at)} is ${a.toFixed(2)} s — a cutaway starts ${INSERT.first} s into the scene at the earliest (the cut into the scene comes first)`);
        if (!(b > a + 0.3)) throw new Error(`${where} ${w}: it ends at ${b.toFixed(2)} s, ${(b - a).toFixed(2)} s after it starts — a cutaway lasts 0.4 s at least`);
        if (b > dur - INSERT.tail + 1e-9) throw new Error(`${where} ${w}: it runs to ${b.toFixed(2)} s, past the scene's end (${dur.toFixed(2)} s) — end it by ${(dur - INSERT.tail).toFixed(2)} s (a shorter dur, or an earlier at)`);
        const prev = plan.inserts[plan.inserts.length - 1];
        if (prev && a < prev.to - 1e-9) throw new Error(`${where} ${w}: it starts at ${a.toFixed(2)} s, while the cutaway before it runs to ${prev.to.toFixed(2)} s — inserts do not overlap`);
        const kind = x.shot != null ? 'shot' : 'block',
          block = kind === 'block' ? insertBlock(x, a) : null;
        plan.inserts.push({ from: +a.toFixed(4), to: +b.toFixed(4), kind, block, shot: x.shot != null ? x.shot : null, label: x.shot != null ? shotLabel(x.shot) : x.object != null ? x.object : `${x.block.type} block` });
        plan.cuts.push({ t: +a.toFixed(4), kind: 'insert' }, { t: +b.toFixed(4), kind: 'back' });
      });
    }
    const nearAny = (t, list, d) => list.some(x => Math.abs(x - t) < d - 1e-9),
      inInsert = (t, pad) => plan.inserts.some(x => t > x.from - pad && t < x.to + pad);
    // coverage: the shots
    let angleCuts = [];
    if (c) {
      if (c.cut === 'auto') {
        angleCuts = autoCuts(words, dur, c).filter(t => !inInsert(t, SLIVER) && !plan.inserts.some(x => t > x.to && t - x.to < c.min));
        // back from a cutaway on the next angle (when it leaves no sliver of a shot)
        for (const x of plan.inserts) if (x.to < dur - SLIVER && !nearAny(x.to, angleCuts, SLIVER)) angleCuts.push(x.to);
        angleCuts.sort((a, b) => a - b);
      } else {
        angleCuts = c.cut.map((x, n) => local(x, `coverage.cut[${n}]`)).sort((a, b) => a - b);
        angleCuts.forEach((t, n) => {
          if (!(t >= 0.3 && t <= dur - 0.3)) throw new Error(`${where} coverage.cut[${n}]: ${quote(c.cut[n])} is ${t.toFixed(2)} s — a cut inside the scene is between 0.3 s and ${(dur - 0.3).toFixed(2)} s`);
          if (n && t - angleCuts[n - 1] < SLIVER) throw new Error(`${where} coverage.cut: two cuts ${(t - angleCuts[n - 1]).toFixed(2)} s apart (at ${angleCuts[n - 1].toFixed(2)} and ${t.toFixed(2)} s) — a shot lasts ${SLIVER} s at least`);
        });
      }
      const bounds = [0].concat(angleCuts, [dur]);
      for (let k = 0; k + 1 < bounds.length; k++) plan.shots.push({ from: +bounds[k].toFixed(4), to: +bounds[k + 1].toFixed(4), angle: k % c.angles.length, label: angleLabel(c.angles[k % c.angles.length]) });
      angleCuts.forEach(t => plan.cuts.push({ t: +t.toFixed(4), kind: 'angle' }));
    }
    // punches: a jump cut closer; never on top of another cut, and a cut to another angle (or a cutaway) ends it
    if (p) {
      let list;
      const busy = angleCuts.concat(plan.inserts.flatMap(x => [x.from, x.to]));
      if (p.at === 'auto') {
        const free = words.map(w => (inInsert(w.t0, SLIVER) || nearAny(Math.max(0, w.t0 - PUNCH.lead), busy, SLIVER + 0.1) ? Object.assign({}, w, { off: true }) : w));
        list = autoPunches(free, dur, p);
      } else {
        const at = p.at.map((x, n) => ({ t: local(x, `punch.at[${n}]`), n })).sort((a, b) => a.t - b.t);
        at.forEach(({ t, n }) => {
          if (!(t >= 0.2 && t <= dur - 0.4)) throw new Error(`${where} punch.at[${n}]: ${quote(p.at[n])} is ${t.toFixed(2)} s — a punch lands between 0.2 s and ${(dur - 0.4).toFixed(2)} s into the scene`);
          if (inInsert(t, 0)) throw new Error(`${where} punch.at[${n}]: ${quote(p.at[n])} (${t.toFixed(2)} s) falls inside a cutaway (insert), where the scene is not on screen — punch before or after it`);
        });
        const uniq = at.filter((x, n) => !n || x.t - at[n - 1].t > 0.15);
        list = holds(
          words,
          dur,
          uniq.map(x => ({ t: x.t, k: wordAt(words, x.t) })),
          p.hold,
        );
      }
      // a later angle cut or cutaway ends the punch (the new picture opens at the shot's own framing); one that would leave a
      // sliver of the unpunched shot after it takes the punch on to it
      const stops = angleCuts.concat(plan.inserts.map(x => x.from)).sort((a, b) => a - b);
      for (const q of list) {
        const inside = stops.find(s => s > q.t + 1e-9 && s < q.end - 1e-9),
          after = stops.find(s => s >= q.end - 1e-9 && s - q.end < SLIVER);
        if (inside != null) q.end = inside;
        else if (after != null) q.end = after;
      }
      // a punch held into the next steps in deeper; a gap between them jumps back out to the shot
      let depth = 0;
      list.forEach((q, n) => {
        depth = n && Math.abs(list[n - 1].end - q.t) < 1e-6 ? depth + 1 : 0;
        q.zoom = +Math.min(PUNCH.top, 1 + (p.zoom - 1) * (1 + PUNCH.deep * depth)).toFixed(4);
        plan.punches.push({ t: q.t, end: q.end, zoom: q.zoom, word: q.word });
        plan.cuts.push({ t: q.t, kind: 'punch' });
        const next = list[n + 1];
        if ((!next || Math.abs(next.t - q.end) > 1e-6) && !nearAny(q.end, stops, 1e-6)) plan.cuts.push({ t: q.end, kind: 'out' });
      });
    }
    plan.cuts.sort((a, b) => a.t - b.t);
    plan.cuts = plan.cuts.filter((c, n) => !n || c.t - plan.cuts[n - 1].t > 1e-6); // one cut per instant (a cutaway's return is the next angle's cut)
    plan.bounds = plan.cuts.map(c => c.t);
    return (PLANS[i] = plan);
  }
  /** The block an insert shows: its own (a copy that fills the whole stage) or a figure of its object, landed at the cut. */
  function insertBlock(x, a) {
    const b = x.block != null ? Object.assign({}, x.block) : { type: 'figure', object: x.object, label: x.label };
    if (x.block == null && x.label == null) delete b.label;
    if (b.at == null && b.land == null && b.enter == null) b.land = a; // there, settled, on the cut (B-roll does not pop in)
    if (!b.box) b.box = R.blocks.slotBox(R.ZONES.stage, b.slot); // the whole stage: the actor is not in the cutaway
    return b;
  }
  const angleLabel = a => (typeof a === 'string' ? a : num(a) ? `${a}°` : plainObject(a) ? Object.keys(a).map(k => `${k} ${typeof a[k] === 'object' ? quote(a[k]) : a[k]}`).join(', ') : String(a));
  /** An insert's shot in a word or two: its subjects (a sentence is read by the realistic parser when it is there). */
  const shotLabel = s => {
    let d = s;
    if (typeof d === 'string') {
      try {
        d = R.real && R.real.parse ? R.real.parse(d).shot : null;
      } catch (e) {
        d = null;
      }
      if (!d) return s;
    }
    return plainObject(d) ? [].concat(d.subject || []).map(x => (typeof x === 'string' ? x : x && (x.object || x.model))).join(' + ') || 'a shot' : 'a shot';
  };

  /** What the edit is at scene-local `local` in scene i (see the reference), or null without an edit. */
  function at(i, local) {
    const P = planOf(i);
    if (!P) return null;
    let id = 1;
    for (const b of P.bounds) if (local >= b - 1e-9) id++;
    let insert = null;
    for (let n = 0; n < P.inserts.length; n++) if (local >= P.inserts[n].from - 1e-9 && local < P.inserts[n].to - 1e-9) insert = n;
    let angle = null,
      spec = null;
    if (P.shots.length) {
      let k = 0;
      while (k + 1 < P.shots.length && local >= P.shots[k + 1].from - 1e-9) k++;
      angle = P.shots[k].angle;
      spec = P.spec.coverage.angles[angle];
    }
    let zoom = 1;
    for (const q of P.punches) if (local >= q.t - 1e-9 && local < q.end - 1e-9) zoom = q.zoom;
    return { angle, spec, zoom, insert, id };
  }
  /** Every cut inside a scene, on the video's timeline. */
  function cuts() {
    if (CUTS) return CUTS;
    const out = [];
    for (let i = 0; i < R.SCENES; i++) {
      const P = planOf(i);
      if (P) for (const c of P.cuts) out.push({ t: +(R.SCENE_STARTS[i] + c.t).toFixed(4), scene: i + 1, kind: c.kind });
    }
    return (CUTS = out);
  }
  function describe(i) {
    const P = planOf(i);
    if (!P) return '';
    const s = x => `${x.toFixed(1)}`,
      parts = [];
    if (P.shots.length) parts.push('coverage ' + P.shots.map(x => `${x.label} ${s(x.from)}–${s(x.to)} s`).join(' · '));
    if (P.punches.length) parts.push('punch ' + P.punches.map(q => `${q.word ? `“${q.word}” ` : ''}${s(q.t)} s ${q.zoom.toFixed(2)}×`).join(' · '));
    if (P.inserts.length) parts.push('insert ' + P.inserts.map(x => `${x.label} ${s(x.from)}–${s(x.to)} s`).join(' · '));
    return parts.join('; ');
  }

  // ── the 2D camera: angles and punches as a zoom about a point ────────────
  /** Where a 2D zoom is about: the target's centre in the scene's settled layout (Reel.marks), else the stage's middle. */
  function originOf(S, on) {
    const key = S.i + '|' + quote(on == null ? null : on);
    if (ORIGINS.has(key)) return ORIGINS.get(key);
    const st = S.stage || R.ZONES.stage;
    let o = [st.x + st.w / 2, st.y + st.h / 2];
    const core = R.camera && R.camera.core;
    if (core && core.resolveTarget) {
      try {
        const b = core.resolveTarget(on == null ? 'figure' : on, R.marks(S.i), `scene ${S.i + 1} edit: on`);
        o = [b.x + b.w / 2, b.y + b.h / 2];
      } catch (e) {
        if (on != null) throw e; // a target the author wrote must be there; the default may fall back to the stage
      }
    }
    ORIGINS.set(key, o);
    return o;
  }
  /** Zoom the camera state by z, keeping world point O where it is on the frame. */
  function zoomAbout(state, z, O) {
    state.x = O[0] - (O[0] - state.x) / z;
    state.y = O[1] - (O[1] - state.y) / z;
    state.zoom *= z;
  }
  function cameraMod(state, T, S) {
    const e = at(S.i, T - R.SCENE_STARTS[S.i]);
    if (!e || e.insert != null) return state;
    const P = PLANS[S.i];
    if (e.spec != null) {
      const a = e.spec,
        z = typeof a === 'string' ? FLAT[a] : a.zoom;
      if (z !== 1) zoomAbout(state, z, originOf(S, typeof a === 'string' ? null : a.on));
    }
    if (e.zoom !== 1) zoomAbout(state, e.zoom, originOf(S, P.spec.punch && P.spec.punch.on));
    state.jump = e.id; // the camera's motion blur never smears across a cut
    return state;
  }

  // ── the insert: the world of a cutaway ───────────────────────────────────
  const INSERT_BASE = 100000; // a realistic insert's shot is a world of its own: scene i's k-th insert is index BASE + i·16 + k
  const INSERTS = new Map();
  function insertScene(S, n, x) {
    const key = S.i * 16 + n;
    let Sx = INSERTS.get(key);
    if (!Sx) {
      Sx = Object.create(S);
      Object.defineProperties(Sx, {
        i: { value: INSERT_BASE + key, enumerable: true },
        def: { value: Object.assign({}, S.def, { shot: x.shot, say: '', blocks: null, block: null }), enumerable: true },
        blocks: { value: null, enumerable: true, writable: true },
        dur: { value: x.to - x.from, enumerable: true },
        insertOf: { value: S.i },
      });
      INSERTS.set(key, Sx);
    }
    return Sx;
  }

  const api = { plan: i => planOf(i), at, cuts, describe, uses, zoomAbout, autoPunches, autoCuts, phraseEnd, starred, FLAT, PUNCH, COVER, INSERT, INSERT_BASE };
  const def = R.extend({
    id: 'edit',
    order: 17,
    about:
      "the director's eye — `coverage: ['front', '3/4']` (two angles of a scene and an edit between them on the phrases), `punch: 'auto' | ['@word']` (jump cuts ~1.2× closer on the stressed words), `insert: { at: '@word', dur, block | object | shot }` (a B-roll cutaway while the narration runs on); Reel.edit.plan(i) / at(i, t) / cuts()",
    keys: { scene: ['punch', 'coverage', 'insert'] },
    boot(e) {
      env.video = e.video;
      env.three = !!(e.style && e.style.id === 'realistic');
      env.voice = null;
      PLANS = [];
      CUTS = null;
      ORIGINS = new Map();
      INSERTS.clear();
      if (R.camera && R.camera.modify) R.camera.modify('edit', null);
      const scenes = (e.video && Array.isArray(e.video.scenes) ? e.video.scenes : []).filter(s => s && typeof s === 'object');
      // the 2D camera carries the angles and the punches; a realistic shot moves its own lens (styles/realistic.js asks at())
      if (!env.three && scenes.some(s => (s.punch != null && s.punch !== false) || (s.coverage != null && s.coverage !== false)) && R.camera && R.camera.modify) R.camera.modify('edit', cameraMod);
    },
    /** A cutaway owns the scene's world while it runs: the background and the insert's block, or another realistic shot. */
    world(ctx, S, local, draw) {
      const sc = S.def;
      if (!sc || sc.insert == null || sc.insert === false) return false;
      const P = planOf(S.i);
      let n = -1;
      for (let k = 0; k < P.inserts.length; k++) if (local >= P.inserts[k].from - 1e-9 && local < P.inserts[k].to - 1e-9) n = k;
      if (n < 0) return false;
      const x = P.inserts[n];
      if (x.kind === 'shot') {
        const st = R.internals.styleOf(S.i);
        st.background(ctx, insertScene(S, n, x), local - x.from);
        draw.decorate();
        return true;
      }
      const keep = S.blocks;
      S.blocks = [x.block];
      try {
        draw.background();
        R.blocks.render(ctx, S);
        draw.decorate();
      } finally {
        S.blocks = keep;
      }
      return true;
    },
    validate(video, e) {
      const out = [],
        scenes = Array.isArray(video && video.scenes) ? video.scenes : [];
      if (!scenes.some(uses)) return out;
      const three = !!(e && e.style && e.style.id === 'realistic');
      env.video = video;
      env.three = three;
      PLANS = [];
      CUTS = null;
      scenes.forEach((sc, i) => {
        if (!uses(sc) || i >= R.SCENES) return;
        const where = `scene ${i + 1}`,
          bad = m => out.push(m);
        if (three && sc.coverage != null && sc.coverage !== false && !sc.shot) bad(`${where} coverage: the angles are angles of the scene's shot, and it has none — give it a shot, or take coverage off`);
        if (sc.punch != null && sc.punch !== false && (sc.punch === 'auto' || sc.punch === true || (plainObject(sc.punch) && (sc.punch.at == null || sc.punch.at === 'auto'))) && !(e.narration && e.narration.scenes && e.narration.scenes[i]))
          bad(`${where} punch 'auto' lands on the narration's stressed words, and this video has no narration manifest — run \`reely narrate\` (--estimate without a voice), or write the times: punch: ['@word', 3.2]`);
        if (sc.droste != null && sc.droste !== false && (sc.punch || sc.coverage)) bad(`${where}: a droste scene holds its frame still — punch and coverage move it; keep one`);
        const before = out.length;
        readPunch(sc.punch, `${where} punch`, bad);
        readCoverage(sc.coverage, `${where} coverage`, bad, three);
        readInserts(sc.insert, `${where} insert`, bad, three);
        if (out.length > before) return;
        try {
          PLANS[i] = undefined;
          planOf(i);
        } catch (err) {
          // a time that cannot be read is the anchor audit's line (said once, with the path); everything else is ours
          if (!/matches nothing|cannot read the anchor|needs a narration manifest|no scene says/.test(err.message)) bad(err.message);
        }
      });
      PLANS = [];
      CUTS = null;
      return out;
    },
    /** record.py's scene cache: an automatic punch or cut reads the voice's stress (the narration audio). */
    fingerprint(i) {
      const sc = defOf(i);
      if (!uses(sc)) return '';
      const voice = root.__VOICE__;
      let h = 2166136261;
      if (voice && voice.amp) for (const x of voice.amp) h = Math.imul(h ^ (x & 255), 16777619);
      return `|edit:${(h >>> 0).toString(16)}`;
    },
    catalog: [
      {
        title: "The edit inside a scene (`punch`, `coverage`, `insert` on a scene; times are scene-local seconds or word anchors)",
        columns: ['key', 'default', 'what it does'],
        rows: [
          ['punch', '—', "`'auto'` · `['@word', 3.2, …]` · `{ at, zoom, hold, on, gap, max }`: a jump cut closer on a word, held to its phrase's end, then a jump back out; two held into each other step in deeper (at most 1.6×)"],
          ['punch.at', "'auto'", "`'auto'`: *starred* words, then the voice's stressed ones, then long content words — not in the first 0.6 s or the last 0.8 s, `gap` apart, one per 3.5 s at most (`max`)"],
          ['punch.zoom · hold', "1.2 · 'phrase'", "1.05…1.6 closer · `'phrase'` (to the end of the word's phrase, 0.6–2.5 s) or seconds"],
          ['punch.on · gap · max', "'figure' · 2 · dur / 3.5", 'what a 2D punch zooms about (a realistic punch lengthens the lens: the camera stays) · the fewest seconds between automatic punches · how many at most'],
          ['coverage', '—', "`['front', '3/4']` or `{ angles, cut, min, max }`: two to four angles of the scene, the edit cutting between them in turn (the first opens the scene)"],
          ['coverage.angles', 'required', "realistic: a view (`front` `3/4` `3/4 broad` `profile`, degrees), a size (`wide` … `headshot`) or `{ angle, size, lens, height }` — the 3D camera moves; other styles: `wide` `medium` (1.3×) `close` (1.6×) about the figure, or `{ zoom, on }`"],
          ['coverage.cut · min · max', "'auto' · 1.5 · 4.5", "`'auto'`: in the pause before a phrase, every shot at least `min` s, a shot over `max` s split on its stressed word; or a list of times"],
          ['insert', '—', "`{ at, dur | to, block | object (+ label) | shot }` or a list: a B-roll cutaway — the world is the insert from `at` (default 1.2 s long) while the narration, the title and the captions carry on"],
          ['insert.block · object · shot', '—', "a block on the scene's background, filling the stage and settled on the cut (its own `at` / `land` time it) · a library object as a figure (with `label`) · realistic: another shot, a sentence or an object as a scene's"],
        ],
      },
    ],
  });
  for (const k of Object.keys(api)) if (!(k in def)) def[k] = api[k];
  R.edit = def;
})(typeof window !== 'undefined' ? window : globalThis);
