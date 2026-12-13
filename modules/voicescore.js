/*!
 * modules/voicescore.js — the score listens to the narrator, and the narration grooves to the grid
 * ─────────────────────────────────────────────────────────────────────────────
 * SCORE TO SPEECH. `voicescore: { follow: true }` next to `scenes` makes the generative score (audio.js compose) play
 * around the voice instead of only ducking under it (the duck stays):
 *   space     under a phrase the pad thins — its upper voices fall to 1 − space (default 0.7: to 30 %) — and the arpeggio
 *             drops out
 *   fill      in a breath of FILL_MIN (0.3 s) or more between two phrases, a pickup of 1–4 notes climbs into the chord the
 *             next phrase starts on, on the beat's halves or quarters (lifted by half the duck where the duck holds)
 *   harmony   a sentence that ends on a rising pitch (a question) resolves to a suspended chord; a falling one resolves
 *             home (the key's tonic) — on the first beat after its last word (the pad turns there, the arpeggio follows),
 *             or on the next bar line when the bar is nearly over. The pitch is the voice's own: window.__VOICE__.pitch,
 *             measured by build.py from the narration audio (tools/_voice.py); without audio the punctuation decides
 *             (? rises, . and ! fall)
 * A phrase is a run of the narration manifest's words closer than PHRASE_GAP; a sentence ends on . ! ? or …
 * SPEECH TO SCORE. `voicescore: { groove: 'beat' | 'half' }` is what `reely narrate` reads (= `--groove`): the stressed
 * syllables are moved onto the beat grid (tools/groove.py). The score needs nothing for it.
 * Everything here is a pure function of the manifest, the voice analysis and the score's grid: the same build, the same
 * notes. A video without `voicescore` composes exactly as before.
 */
(function (root) {
  'use strict';
  const R = root.Reel;
  if (!R || !R.extend) return;

  const KEYS = ['follow', 'groove', 'space', 'fill', 'harmony'];
  const PHRASE_GAP = 0.15, // words further apart are two phrases (tools/groove.py: the same)
    FILL_MIN = 0.3, // the shortest breath a pickup fits in
    RISE = 1.5; // semitones the end of a sentence must climb (or fall) to count as a question (or a statement)
  const quote = v => (typeof v === 'string' ? `'${v}'` : JSON.stringify(v));

  /** { cfg, problems }: the video's `voicescore` read; cfg null when the score does not follow the voice. */
  function read(v) {
    const problems = [];
    if (v == null || v === false) return { cfg: null, groove: null, problems };
    if (typeof v !== 'object' || Array.isArray(v)) {
      problems.push(`voicescore: { follow: true, groove: 'beat' } — got ${quote(v)}`);
      return { cfg: null, groove: null, problems };
    }
    for (const k of Object.keys(v))
      if (!KEYS.includes(k)) {
        const near = KEYS.find(x => x[0] === k[0] || x.slice(0, 3) === String(k).slice(0, 3));
        problems.push(`voicescore: unknown key '${k}'${near ? ` — did you mean '${near}'?` : ''} (have: ${KEYS.join(' ')})`);
      }
    for (const k of ['follow', 'fill', 'harmony'])
      if (v[k] != null && typeof v[k] !== 'boolean') problems.push(`voicescore.${k}: true or false — got ${quote(v[k])}`);
    if (v.groove != null && v.groove !== false && v.groove !== 'beat' && v.groove !== 'half')
      problems.push(`voicescore.groove: 'beat' or 'half' (what \`reely narrate\` lands the stressed syllables on) — got ${quote(v.groove)}`);
    if (v.space != null && !(typeof v.space === 'number' && v.space >= 0 && v.space <= 1))
      problems.push(`voicescore.space: 0…1, how far the pad's upper voices fall under a phrase (default 0.7) — got ${quote(v.space)}`);
    const cfg = v.follow
      ? { space: v.space == null ? 0.7 : v.space, fill: v.fill !== false, harmony: v.harmony !== false }
      : null;
    return { cfg, groove: v.groove || null, problems };
  }

  /** The narration manifest's words on the video's timeline, [{ w, t0, t1 }] (the captions may be off: these are the voice's). */
  function manifestWords() {
    const N = (root.__VIDEO_META__ || {}).narration;
    if (!N || !Array.isArray(N.scenes)) return [];
    return R.type.words(N.scenes.flatMap(s => s.words || []));
  }

  /** Words → phrases [{ t0, t1, last }] (last: the phrase's last word, its punctuation says whether a sentence ends there). */
  function phrasesOf(words, gap = PHRASE_GAP) {
    const out = [];
    for (const w of words) {
      const p = out[out.length - 1];
      if (p && w.t0 - p.t1 <= gap) {
        p.t1 = Math.max(p.t1, w.t1);
        p.last = w.w;
      } else out.push({ t0: w.t0, t1: w.t1, last: w.w });
    }
    for (const p of out) {
      const end = String(p.last).replace(/[*"'’”)\]]+$/, '');
      p.sentence = /[.!?…]$/.test(end);
      p.question = /\?$/.test(end);
    }
    return out;
  }

  const median = xs => {
    const s = xs.slice().sort((a, b) => a - b);
    return s.length ? (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2 : 0;
  };
  /**
   * The pitch contour at the end of [t0, t1] (timeline seconds): voice = { hop, pitch: [half-semitones, 0 unvoiced] },
   * at = the narration's offset on the timeline. → { dir: 'rise' | 'fall' | 'level', delta } (semitones, last third of
   * the voiced frames of the final 0.8 s against the two thirds before), or null when too little of it is voiced.
   */
  function contour(voice, t0, t1, at = 0) {
    if (!voice || !Array.isArray(voice.pitch) || !voice.hop) return null;
    const a = Math.max(0, Math.floor((Math.max(t0, t1 - 0.8) - at) / voice.hop)),
      b = Math.min(voice.pitch.length - 1, Math.ceil((t1 + 0.05 - at) / voice.hop)),
      st = [];
    for (let k = a; k <= b; k++) if (voice.pitch[k] > 0) st.push(voice.pitch[k] / 2);
    if (st.length < 6) return null;
    const cut = Math.round((st.length * 2) / 3),
      delta = median(st.slice(cut)) - median(st.slice(0, cut));
    return { dir: delta >= RISE ? 'rise' : delta <= -RISE ? 'fall' : 'level', delta: Math.round(delta * 100) / 100 };
  }

  /**
   * The plan: { phrases, turns: [{ t, kind: 'sus' | 'home', at, source }], inside(t, pad) }. o: { words, voice,
   * narrationAt, beat, duration }. A sentence's end turns the harmony at the first beat line after its last word.
   */
  function plan(o) {
    const phrases = phrasesOf(o.words || []),
      turns = [];
    for (const p of phrases) {
      if (!p.sentence) continue;
      const c = contour(o.voice, p.t0, p.t1, o.narrationAt || 0),
        dir = c ? c.dir : p.question ? 'rise' : 'fall';
      if (dir === 'level') continue;
      const t = Math.ceil((p.t1 - 1e-6) / o.beat) * o.beat;
      if (t < o.duration) turns.push({ t: Math.round(t * 1e6) / 1e6, kind: dir === 'rise' ? 'sus' : 'home', at: p.t1, source: c ? 'pitch' : 'text', delta: c ? c.delta : null });
    }
    const inside = (t, pad = 0) => phrases.some(p => t >= p.t0 - pad && t < p.t1 + pad);
    return { phrases, turns, inside };
  }

  const near = (m, pool) => {
    let best = m,
      d = Infinity;
    for (const p of pool)
      for (let o = -24; o <= 24; o += 12) {
        const x = p + o,
          dd = Math.abs(x - m);
        if (dd < d - 1e-9) (d = dd), (best = x);
      }
    return best;
  };

  /**
   * Apply the plan to the composed events (audio.js compose) → the new event list. ctx: { cfg, plan, bar, beat, chords
   * (one per bar: { t, notes, d, chord, upper, scale }), voicing(chordEntry, d, chord) → { notes, upper, rootPc } (voiced
   * near the entry's), arpGain(t), reverb(t), duckDb }.
   */
  function apply(ev, ctx) {
    const { cfg, plan: P, bar, beat } = ctx;
    let out = ev.slice();
    // ── harmony: a question hangs on a suspension, a statement comes home
    if (cfg.harmony) {
      const done = new Set();
      for (const turn of P.turns) {
        let b = Math.floor((turn.t + 1e-6) / bar);
        let ts = turn.t;
        if (ts - b * bar < 0.9 * beat) ts = b * bar; // a beat into the bar: the whole bar turns
        else if ((b + 1) * bar - ts < beat * 0.99) (b += 1), (ts = b * bar); // nearly over: the next bar does
        if (done.has(b)) continue;
        const c = ctx.chords[b];
        if (!c) continue;
        const want = turn.kind === 'sus' ? (c.chord === 'sus' ? null : { d: c.d, chord: 'sus' }) : c.d === 0 ? null : { d: 0, chord: c.chord };
        if (!want) continue;
        done.add(b);
        const v = ctx.voicing(c, want.d, want.chord),
          barT = b * bar,
          end = barT + bar;
        const split = (e, fn) => {
          if (ts <= e.t + 1e-6) return fn(e); // the whole event
          const rest = Object.assign({}, e, { t: ts, dur: e.t + e.dur - ts, attack: Math.min(e.attack == null ? 0.3 : e.attack, 0.35), turn: turn.kind });
          e.dur = ts - e.t;
          fn(rest);
          out.push(rest);
        };
        for (const e of out.slice()) {
          if (Math.abs(e.t - barT) > 1e-6) {
            if (e.type === 'arp' && e.t >= ts - 1e-6 && e.t < end) e.note = near(e.note, v.upper); // the arpeggio follows the turn
            continue;
          }
          if (e.type === 'pad')
            split(e, x => {
              x.notes = v.notes;
              x.turn = turn.kind;
            });
          else if (e.type === 'sub' && turn.kind === 'home')
            split(e, x => {
              let n = 36 + v.rootPc;
              if (n > 45) n -= 12;
              x.note = n;
            });
        }
        c.turn = turn.kind;
      }
    }
    // ── space: the arpeggio steps out of the phrases, the pad's upper voices thin under them
    out = out.filter(e => !(e.type === 'arp' && P.inside(e.t, 0.05)));
    const regions = P.phrases.map(p => [p.t0, p.t1]);
    for (const e of out)
      if (e.type === 'pad' && cfg.space > 0 && regions.some(r => r[1] > e.t && r[0] < e.t + e.dur + 2)) e.thin = { regions, depth: cfg.space };
    // ── fill: a pickup in every breath, into the chord the next phrase starts on
    if (cfg.fill) {
      const ph = P.phrases;
      for (let k = 0; k + 1 < ph.length; k++) {
        const e = ph[k].t1,
          s = ph[k + 1].t0,
          gap = s - e;
        if (gap < FILL_MIN) continue;
        const step = gap >= 1.5 * beat ? beat / 2 : beat / 4,
          lo = e + 0.06,
          hi = s - 0.04,
          lines = [];
        for (let x = Math.ceil(lo / step - 1e-9) * step; x <= hi + 1e-9; x += step) lines.push(x);
        const n = Math.min(lines.length, gap < 0.5 ? 1 : gap < 0.9 ? 2 : gap < 1.5 ? 3 : 4);
        if (!n) continue;
        const target = sounding(out, s) || [],
          up = target.slice(1).sort((x, y) => x - y);
        if (!up.length) continue;
        const pool = up.concat(up[0] + 12).map(m => m + 12),
          notes = pool.slice(-n - 1, -1).length === n ? pool.slice(-n - 1, -1) : pool.slice(-n),
          ducked = gap < 1.0; // audio.js speechRegions holds the duck across a breath under a second: half of it is given back
        lines.slice(-n).forEach((t, i) =>
          out.push({
            type: 'arp',
            fill: true,
            t: Math.round(t * 1e6) / 1e6,
            note: notes[i],
            gain: ctx.arpGain(t) * 0.85 * (ducked ? Math.pow(10, (ctx.duckDb || 0) / 40) : 1),
            dur: Math.min(beat * 0.9, 0.8),
            pan: i % 2 ? 0.3 : -0.3,
            bright: 0.7,
            rev: ctx.reverb(t) * 0.7,
            delay: 0.25,
          }),
        );
      }
    }
    return out.sort((a, b) => a.t - b.t);
  }
  /** The pad notes sounding at t (the latest pad that has started by then). */
  function sounding(ev, t) {
    let got = null;
    for (const e of ev) if (e.type === 'pad' && e.t <= t + 1e-6 && e.t + e.dur > t - 1e-6) got = e;
    return got && got.notes;
  }

  /** The video's settings, for audio.js: null unless `voicescore.follow` is on (and the extension is installed). */
  function active(video) {
    if (!R.ext || !R.ext('voicescore')) return null;
    const r = read(video && video.voicescore);
    return r.problems.length ? null : r.cfg;
  }

  R.voicescore = { read, plan, apply, contour, phrasesOf, active, words: manifestWords, PHRASE_GAP, FILL_MIN, RISE };

  R.extend({
    id: 'voicescore',
    order: 64,
    about:
      "the score listens to the narrator — `voicescore: { follow: true }`: the generative score thins its pad and drops the arpeggio under every phrase, plays a pickup into each breath, and resolves a sentence that rises (a question) to a suspended chord and one that falls home (the voice's pitch: window.__VOICE__.pitch); `groove: 'beat' | 'half'` is `reely narrate --groove`: the stressed syllables on the beat grid",
    keys: { video: ['voicescore'], audio: ['voicescore'], meta: ['narration', 'music'] },
    catalog: [
      {
        title: "Voicescore (`voicescore: { … }` next to `scenes`; `reely narrate … --groove` reads `groove`)",
        columns: ['key', 'default', 'what it does'],
        rows: [
          ['follow', 'false', 'the generative score listens to the narration: space under phrases, fills in breaths, harmony after sentences (the duck stays)'],
          ['space', '0.7', "0…1: how far the pad's upper voices fall under a phrase (the arpeggio always steps out)"],
          ['fill', 'true', 'a pickup of 1–4 notes in every breath of 0.3 s or more, climbing into the next phrase’s chord'],
          ['harmony', 'true', 'a sentence ending on a rising pitch resolves to a suspended chord, a falling one to the tonic'],
          ['groove', '—', "'beat' · 'half': `reely narrate` lands the stressed syllables within 40 ms of the grid (phrases nudged in their silences, stretched ±6 %)"],
        ],
      },
    ],
    validate(video, env) {
      const r = read(video.voicescore),
        out = r.problems;
      if (r.cfg) {
        const N = env && env.narration,
          meta = (env && env.meta) || {};
        if (!N || !Array.isArray(N.scenes))
          out.push(
            'voicescore.follow: the score listens to the narration, and this video has no narration manifest — run `reely narrate` and set //@narration <name>.narration.json',
          );
        if (meta.music && meta.music.file)
          out.push(`voicescore.follow: the score that listens is the generative one, and //@music file=${meta.music.file} replaces it — remove follow, or the file`);
      }
      return out;
    },
  });
})(typeof window !== 'undefined' ? window : globalThis);
