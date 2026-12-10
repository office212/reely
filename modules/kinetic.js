/*!
 * modules/kinetic.js — the narration as moving type, and an actor that acts and speaks it
 * ─────────────────────────────────────────────────────────────────────────────
 * KINETIC TYPE. `block: { type: 'kinetic', style: 'slam' }` (or the scene key `kinetic: 'slam'`) sets the words the
 * scene says in its stage, each one landing as it is spoken (the narration manifest's word timings):
 *   style      'pop' (default) · 'slam' · 'type' · 'wave' · 'stack' · 'split' — STYLES below
 *   emphasis   ['@word', …]: these words are bigger and in the accent; *starred* words in the `say` are too (the stars
 *              are not spoken: `reely narrate` drops them before the voice, the manifest keeps them, the captions and
 *              the type strip them)
 *   stress     true (default) — a word the voice stresses (its peak level well above the sentence's: window.__VOICE__,
 *              measured by build.py from the narration audio) is set heavier and a little larger; without audio, none
 *   beat       true | 'beat' | 'half' | 'bar' — each word lands on the nearest line of the music's grid (within its
 *              word, never later than 0.1 s after it is said)
 *   from, to   only the words said in [from, to) (seconds or anchors): two kinetic blocks in two slots split a scene
 *   size       the largest type size in px (default: as large as the stage allows, 150 at most)
 *   color, accent   the colour of the words and of the emphasised ones (palette roles or literals)
 *   captions   true keeps the caption chip. By default a scene with kinetic type shows no captions: the type IS the
 *              caption (Reel.internals.captionsOff)
 * The words are broken into lines that fit the stage (fit(), in the style's display font; a sentence end always ends a
 * line) and composed as a poster: each line set to fill the width (a short one up to FILL ×), the small function words
 * SMALL ×, an emphasised word on a bar of the accent and a stressed one over an accent rule; the lines already said stay
 * on the page while the next lands, a full page sliding up to make room, a sentence said carried RECEDE × smaller above
 * the one being said (poster(), lineAt()) — so the stage never empties at a page turn. Set in the style's fonts, timed by the motion
 * signature (Reel.blocks.pop) and drawn through Reel.blocks.text, so the layout QA judges every word. While a word is
 * still flying in, the QA judges the place it lands on (its box is reported there, invisibly) and the flight is drawn
 * with the QA muted, as a whip of the camera is.
 *
 * AUTOMATIC ACTING. `actor: { act: 'auto' }` derives the pose track from the `say` by the rules in ACT (data, below):
 * a question thinks, an exclamation or an emphasised word is a wow, "you" / "this" / "look" point, a greeting waves, a
 * list is counted off (count1 · count2 · count3 where the style has them, else point), and the actor rests in idle —
 * breathing, blinking: the rig's own idle life — between them. A pose track the scene writes wins (`pose:`).
 * LIP-SYNC. `actor: { lips: true }` (the default with act: 'auto') moves the actor's mouth with the narration:
 * with audio, the voice's level and spectral centroid per 10 ms give a viseme (visemeOf: closed · open · wide · round);
 * without (`reely narrate --estimate`), the word timings and the letters do (visemeLetters). The engine's shared face
 * draws it (Reel.face, in the style's own ink); papercut, pixel, watercolor and dotmatrix draw their own mouths from
 * Reel.talking(). Between words the mouth is the pose's, so a silent actor looks exactly as before. Styles without a
 * face (realistic, three3d) have no mouth to move.
 */
(function (root) {
  'use strict';
  const R = root.Reel;
  if (!R || !R.extend) return;
  const { clamp, lerp, ease } = R;

  const STYLES = {
    pop: 'each word pops up in place as it is said (the motion signature’s pop)',
    slam: 'each word slams down from twice its size; an emphasised one jolts the whole page',
    type: 'typewritten: the letters arrive across the word’s own duration, a cursor after them',
    wave: 'each word rises into place and the line keeps a slow wave running through it',
    stack: 'one short line at a time, each sized to fill the stage’s width, stacked down the stage',
    split: 'each word arrives in two halves — the top from the left, the bottom from the right — that meet',
  };
  const KEYS = ['type', 'style', 'emphasis', 'stress', 'beat', 'from', 'to', 'size', 'color', 'accent', 'captions', 'slot', 'box', 'title', 'pulse'];
  const SPELL = {
    at: "kinetic type is timed by its words — each lands as it is said; `from: '@word'` starts the type at a word",
    land: "kinetic type is timed by its words — each lands as it is said; `to: '@word'` ends it",
    enter: 'kinetic type has no entrance of its own: each word is its entrance',
    stagger: 'the words land on their own timings, not on a stagger',
  };
  const LH = 1.26; // line height: a word's box is 1.14 × its size (Reel.blocks.text), the rest is the air the wave bobs in
  const EM = 1.3, // an emphasised word's size
    STRESS = 1.1, // a stressed one's
    SMALL = 0.72, // a small function word's ("the", "of", "and"): the poster's hierarchy
    FILL = 1.7, // a short line is set up to this much larger, so it fills the stage's width
    RECEDE = 0.62, // the lines of a sentence already said, carried above the one being said
    TURN = 0.34; // seconds a new line takes to make its room (the lines above it slide up, the oldest leave)
  /** The small words of English a poster sets smaller: articles, prepositions, conjunctions, the copula. */
  const SMALLS = new Set(
    'a an the of to in on at by for from with into onto as and or but nor so than that is are was were be been its it'.split(' '),
  );
  const quote = v => (typeof v === 'string' ? `'${v}'` : JSON.stringify(v));

  // ── words ──────────────────────────────────────────────────────────────
  /** The words with their emphasis: *a span* in the say (stars toggle across words, as in a title). Stars stripped. */
  function marked(words) {
    let on = false;
    return words.map(w => {
      let s = String(w.w),
        em = on;
      if (s[0] === '*') {
        em = on = true;
        s = s.slice(1);
      }
      const m = s.match(/^(.*?)\*([^\w*]*)$/);
      if (m) {
        s = m[1] + m[2];
        on = false;
      }
      return { text: s.replace(/\*/g, ''), em, t0: w.t0, t1: w.t1 };
    });
  }
  const STOP = /[.!?…]["'”’)]*$/,
    CLAUSE = /[,;:—–]["'”’)]*$/;

  /**
   * Break words into lines and pages that fit a box — a pure function. items: [{ text, scale }] (scale: 1, EM, STRESS…);
   * measure(text, size) → px. o: { size (largest), min (smallest, 56), lh (line height), mode: 'flow' | 'stack' }.
   * → { size, space, pages: [{ lines: [{ items: [n…], w, h, size }], h }], scale? } — every item on exactly one line, in
   * order; `scale` (per item) only when a word is wider than the box at the smallest size and is set smaller to fit;
   * a line of 'stack' carries its own size (filling the width). A sentence end always ends a page; a clause end ends a
   * line once it is half full.
   */
  function fit(items, box, o, measure) {
    const n = items.length,
      lh = o.lh || LH,
      min = o.min || 56,
      stack = o.mode === 'stack',
      floor = Math.min(min, 24);
    let size = Math.min(o.size || 150, box.h / (stack ? 2.6 : 3.4));
    size = Math.max(min, size);
    // the room the style's motion needs above and below a page at this size (o.pad: px, or a function of the size) —
    // less the air a line already carries around its words (the line height's share over a word's own 1.14)
    const padAt = s => Math.max(0, (typeof o.pad === 'function' ? +o.pad(s) || 0 : +o.pad || 0) - (s * (lh - 1.14)) / 2);
    // the breaker's first pass measures a page before an emphasised word has joined its last line, so a page can come
    // out taller than the box: when one does (or leaves no room for the motion), the lines are paged again by their
    // true heights; a layout that fitted is left exactly as it was
    const lay = (its, s) => {
      const r = breakAt(its, box, s, lh, stack, measure, stack ? 1 : +o.fill || 1),
        room = box.h - 2 * padAt(s) + 0.5;
      return widows(r.pages.every(p => p.h <= room) ? r : repage(r, room), items, room);
    };
    for (;;) {
      const r = lay(items, size),
        tooWide = items.some(it => measure(it.text, size * (it.scale || 1)) > box.w),
        lines = r.pages.reduce((a, p) => a + p.lines.length, 0),
        thin = !stack && n >= 4 && n / lines < (+o.fill > 1 && n >= 8 ? 2.4 : 1.6), // one word a line everywhere: smaller type reads better (a long poster wants fuller lines: its short ones grow back)
        tall = r.pages.some(p => p.h > box.h - 2 * padAt(size) + 0.5); // a single line taller than the box
      if ((!tooWide && !thin && !tall) || size <= (tall ? floor : min)) {
        r.size = size;
        if (tooWide) {
          // a word wider than the box even at the smallest size: that word alone is set smaller, so it still fits
          r.scale = items.map(it => {
            const sc = it.scale || 1,
              w = measure(it.text, size * sc);
            return w > box.w ? (sc * box.w * 0.98) / w : sc;
          });
          const again = lay(
            items.map((it, k) => Object.assign({}, it, { scale: r.scale[k] })),
            size,
          );
          again.size = size;
          again.scale = r.scale;
          return again;
        }
        return r;
      }
      size = Math.max(tall ? floor : min, size * 0.92);
    }
  }
  /**
   * No widow page: a page of one short line (one or two words) that the height turned to — not a sentence end — takes
   * the last line of the page before, when that page keeps two lines or more and the pair fits: "…begin splitting" /
   * "the sugar." reads as one beat instead of two words alone on the stage.
   */
  function widows(r, items, room) {
    for (let p = 1; p < r.pages.length; p++) {
      const a = r.pages[p - 1],
        b = r.pages[p],
        last = a.lines[a.lines.length - 1],
        end = items[last.items[last.items.length - 1]];
      if (b.lines.length !== 1 || b.lines[0].items.length > 2 || a.lines.length < 3 || STOP.test(end.text) || b.h + last.h > room) continue;
      a.lines.pop();
      a.h -= last.h;
      b.lines.unshift(last);
      b.h += last.h;
    }
    return r;
  }
  /** The same lines, paged by their true heights: a page takes lines while they fit `room`; a sentence end still turns it. */
  function repage(r, room) {
    const pages = [];
    for (const pg of r.pages) {
      let page = { lines: [], h: 0 };
      for (const ln of pg.lines) {
        if (page.lines.length && page.h + ln.h > room) {
          pages.push(page);
          page = { lines: [], h: 0 };
        }
        page.lines.push(ln);
        page.h += ln.h;
      }
      if (page.lines.length) pages.push(page);
    }
    return { space: r.space, pages };
  }
  function breakAt(items, box, size, lh, stack, measure, fill) {
    const space = measure(' ', size),
      pages = [],
      emTop = items.some(it => it.em) ? Math.min(fill, Math.max(...items.filter(it => it.em).map(it => it.scale || 1))) : fill;
    let page = { lines: [], h: 0 },
      line = null;
    const close = () => {
      if (!line) return;
      const poster = stack || fill > 1,
        prev = page.lines[page.lines.length - 1],
        smallOf = ln => ln.items.every(n => items[n].small);
      // a line of small words alone ("and", "of the") joins the line before it when it fits there: a poster never
      // sets a lone function word large
      if (poster && prev && smallOf(line)) {
        const pw = prev.w0 != null ? prev.w0 : prev.w,
          add = space * Math.max(prev.top, line.top) + line.w;
        if (pw + add <= box.w) {
          page.h -= prev.h;
          prev.items.push(...line.items);
          prev.w0 = pw + add;
          prev.top = Math.max(prev.top, line.top);
          line = prev;
          page.lines.pop();
        }
      }
      const w0 = line.w0 != null ? line.w0 : line.w,
        small = smallOf(line);
      line.w0 = w0;
      let k = 1;
      if (stack && !small)
        // the line fills the width: its own size, between the base and twice it
        // (never so tall that two lines no longer fit the box: the page always carries the line before)
        k = Math.max(1, Math.min(clamp(box.w / Math.max(1, w0), 1, 2), box.h / (2.3 * size * line.top * lh))) * 0.98;
      else if (fill > 1 && !small) {
        // a poster's line: a short one is set larger until it spans the width (at most `fill` ×), a full one as it is;
        // a line of small words alone keeps its size
        const cap = line.items.some(n => items[n].em) ? fill : emTop; // never larger than an emphasised word: it leads the page
        k = Math.max(1, Math.min(cap, (box.w * 0.98) / Math.max(1, w0)));
      }
      if (poster) {
        line.size = size * k;
        line.w = w0 * k;
        line.h = size * line.top * lh * k;
      }
      page.lines.push(line);
      page.h += line.h;
      line = null;
    };
    const turn = () => {
      close();
      if (page.lines.length) pages.push(page);
      page = { lines: [], h: 0 };
    };
    const fits = h => page.h + h <= box.h + 0.5;
    for (let n = 0; n < items.length; n++) {
      const it = items[n],
        s = size * (it.scale || 1),
        w = measure(it.text, s);
      const lineW = line ? line.w + space * Math.max(line.top, it.scale || 1) + w : w;
      let carry = null;
      // (a stack line of small words alone takes the next word as long as the box is wide enough: "the nectar")
      const smallSoFar = stack && line && line.items.every(k => items[k].small) && lineW <= box.w;
      if (line && !smallSoFar && (lineW > (stack ? box.w * 0.62 : box.w) || (stack && line.items.length >= 3))) {
        // a poster never ends a line on a small word ("…splitting the" / "sugar."): it goes down with the next word
        const lastN = line.items[line.items.length - 1];
        if (fill > 1 && line.items.length >= 2 && items[lastN].small && !CLAUSE.test(items[lastN].text)) {
          carry = line.items.pop();
          line.top = line.items.reduce((m, k) => Math.max(m, items[k].scale || 1), 1);
          line.w = line.items.reduce((a, k, j) => a + measure(items[k].text, size * (items[k].scale || 1)) + (j ? space * line.top : 0), 0);
          line.h = size * line.top * lh;
        }
        close();
      }
      if (!line) {
        const h = s * lh;
        if (page.lines.length && !fits(stack ? h * 2 : h)) turn();
        line = { items: [], w: 0, h: 0, top: 1 };
      }
      if (carry != null) {
        const sc = items[carry].scale || 1;
        line.items.push(carry);
        line.w = measure(items[carry].text, size * sc);
        line.top = Math.max(1, sc);
      }
      line.w = line.items.length ? line.w + space * Math.max(line.top, it.scale || 1) + w : w;
      line.items.push(n);
      line.top = Math.max(line.top, it.scale || 1);
      line.h = size * line.top * lh;
      if (n + 1 < items.length) {
        if (STOP.test(it.text)) turn();
        else if (CLAUSE.test(it.text) && line.w > (stack ? 0 : box.w * 0.5)) close();
      }
    }
    turn();
    // the emphasised word leads the page: a filled line without it is set back until its largest word is at most 1 / 1.2
    // of the largest emphasised word (lines only shrink: every page still fits)
    if (fill > 1 && !stack) {
      const all = pages.flatMap(pg => pg.lines),
        lead = Math.max(0, ...all.flatMap(ln => ln.items.filter(n => items[n].em).map(n => ln.size * (items[n].scale || 1))));
      if (lead > 0)
        for (const pg of pages)
          for (const ln of pg.lines) {
            if (ln.items.some(n => items[n].em) || ln.size <= size) continue;
            const top = ln.size * ln.top,
              k = Math.max(size / ln.size, Math.min(1, lead / 1.3 / top));
            if (k >= 1) continue;
            pg.h -= ln.h * (1 - k);
            ln.size *= k;
            ln.w *= k;
            ln.h *= k;
          }
    }
    return { space, pages };
  }

  /** Where each item sits: [{ x (centre), y (centre), size, w, page, line }] — pages centred in the box. */
  function place(items, box, F, measure) {
    const out = new Array(items.length);
    F.pages.forEach((pg, p) => {
      let h = 0;
      for (const ln of pg.lines) h += ln.h;
      let y = box.y + (box.h - h) / 2;
      pg.lines.forEach((ln, l) => {
        const base = ln.size || F.size,
          sp = measure(' ', base),
          sc = n => (F.scale ? F.scale[n] : items[n].scale || 1), // fit() may have set an over-long word smaller
          ws = ln.items.map(n => measure(items[n].text, base * sc(n))),
          tot = ws.reduce((a, b) => a + b, 0) + sp * (ln.items.length - 1);
        let x = box.x + (box.w - tot) / 2;
        const cy = y + ln.h / 2;
        ln.items.forEach((n, j) => {
          out[n] = { x: x + ws[j] / 2, y: cy, size: base * sc(n), w: ws[j], page: p, line: l };
          x += ws[j] + sp;
        });
        y += ln.h;
      });
    });
    return out;
  }

  /**
   * When each word lands (scene-local): its first sound, less a hair (the eye leads the ear) — or, with a grid, the
   * nearest grid line within the word. Never before the word before it. grid(t) → the nearest line, or null.
   */
  function landTimes(words, grid) {
    const out = [];
    let last = -Infinity;
    for (const w of words) {
      let a = w.t0 - 0.05;
      if (grid) {
        const g = grid(w.t0);
        if (g != null && g >= w.t0 - Math.max(0.12, w.t1 - w.t0) && g <= w.t0 + 0.1) a = g;
      }
      a = Math.max(a, last);
      out.push(a);
      last = a;
    }
    return out;
  }

  /**
   * Which words the voice stresses: the peak level in each word's window against the median word's — a word 1.3 × the
   * median and in the loudest fifth. voice: window.__VOICE__ ({ hop, amp }), start: the scene's start on the timeline.
   */
  function stressOf(words, voice, start) {
    if (!voice || !voice.amp || !words.length) return words.map(() => false);
    const peak = words.map(w => {
      const a = Math.max(0, Math.floor((start + w.t0) / voice.hop)),
        b = Math.min(voice.amp.length - 1, Math.ceil((start + w.t1) / voice.hop));
      let m = 0;
      for (let k = a; k <= b; k++) m = Math.max(m, voice.amp[k]);
      return m;
    });
    const sorted = peak.slice().sort((x, y) => x - y),
      med = sorted[Math.floor(sorted.length / 2)],
      top = sorted[Math.floor(sorted.length * 0.8)];
    return peak.map(p => words.length >= 3 && p > 0 && p >= med * 1.3 && p >= top);
  }

  // ── the block ──────────────────────────────────────────────────────────
  const fits = new WeakMap(); // spec → { key, items, F, at, lands }: the layout of a block, made once per fonts and stage
  const muted = fn => {
    const was = R.qa.mute;
    R.qa.mute = true;
    try {
      fn();
    } finally {
      R.qa.mute = was;
    }
  };
  /** The block's words, layout and landing times — cached on the spec (the fonts and the box are in the key). */
  function layoutOf(ctx, S, spec, box) {
    const fonts = R.type.fonts,
      key = [S.i, box.x, box.y, box.w, box.h, fonts.display, fonts.body].join('|');
    let L = fits.get(spec);
    if (L && L.key === key) return L;
    const from = spec.from == null ? -Infinity : S.at(spec.from),
      to = spec.to == null ? Infinity : S.at(spec.to),
      all = marked(S.words),
      emAt = new Set((spec.emphasis || []).map(a => +S.at(a).toFixed(3))),
      voice = spec.stress === false ? null : root.__VOICE__,
      stressed = stressOf(S.words, voice, S.start),
      items = [];
    all.forEach((w, n) => {
      if (!(w.t0 >= from && w.t0 < to) || !w.text) return;
      const em = w.em || emAt.has(+w.t0.toFixed(3)),
        st = !em && stressed[n];
      const small = !em && !st && SMALLS.has(bare(w.text));
      items.push({ text: w.text, em, stress: st, small, scale: em ? EM : st ? STRESS : small ? SMALL : 1, t0: w.t0, t1: w.t1 });
    });
    const style = spec.style || 'pop',
      weight = 800,
      measure = (str, size) => R.type.measure(ctx, str, `${weight} ${(+size).toFixed(2)}px ${fonts.display}`),
      F = fit(items, box, { size: spec.size, lh: LH, mode: style === 'stack' ? 'stack' : 'flow', fill: spec.size ? 1 : FILL, pad: envelope(style, items) }, measure),
      at = place(items, box, F, measure);
    let grid = null;
    if (spec.beat) {
      const unit = spec.beat === true ? 'beat' : spec.beat;
      grid = t => {
        const g = R.beats.nearest(S.start + t, unit);
        return g == null ? null : g - S.start;
      };
    }
    const lands = landTimes(items, grid),
      pageAt = F.pages.map(pg => lands[pg.lines[0].items[0]]); // a page shows from its first word
    const P = poster(items, F, box, lands, envelope(style, items));
    L = { key, items, F, at, lands, pageAt, weight, measure, P };
    fits.set(spec, L);
    return L;
  }
  /**
   * The room a style's settled motion needs above and below a page, as a function of the type size: the wave's bob
   * (3.5 % of an emphasised word's size either way), the jolt of a slam's emphasised word (JOLT px × its scale, decaying).
   * The fitter keeps it free inside the box, so no word leaves the box while it lives.
   */
  const JOLT = 9;
  function envelope(style, items) {
    if (style === 'wave') return s => s * 0.035 * items.reduce((m, it) => Math.max(m, it.scale || 1), 1);
    if (style === 'slam') return items.some(it => it.em) ? JOLT * EM * 1.05 : 0;
    return 0;
  }
  const DUR = { pop: 0.34, slam: 0.22, type: 0, wave: 0.5, stack: 0.32, split: 0.42 };

  /**
   * The poster: the fitted lines as one column that grows down the stage and scrolls — a pure function of the layout.
   * Every line (its words placed by place(), its own size) belongs to a sentence; while line c is the one being said,
   * the page shows lines a…c: as many of the lines before c as fit the box above it, those of an earlier sentence set
   * RECEDE × smaller (the sentence said, carried as a kicker above the one being said). The column is centred in the box,
   * so it grows from the middle and a full page slides up as the next line makes its room — the stage never empties at
   * a page turn. → { lines: [{ items, sent, h, first }], states: [{ a, c, y: [centre per line 0…c], r: [scale] }] }.
   */
  function poster(items, F, box, lands, pad) {
    const lines = [];
    let sent = 0;
    for (const pg of F.pages)
      for (const ln of pg.lines) {
        lines.push({ items: ln.items, sent, h: ln.h, size: ln.size || F.size, first: ln.items[0] });
        if (STOP.test(items[ln.items[ln.items.length - 1]].text)) sent++;
      }
    const padPx = typeof pad === 'function' ? +pad(F.size) || 0 : +pad || 0,
      room = box.h - 2 * Math.max(0, padPx - (F.size * (LH - 1.14)) / 2) + 0.5;
    const states = lines.map((ln, c) => {
      // a sentence said is set RECEDE × the size of the line being said, at most (a filled short line recedes further)
      const r = lines.slice(0, c + 1).map(l => (l.sent < ln.sent ? RECEDE * Math.min(1, ln.size / l.size) : 1));
      let a = c,
        H = lines[c].h;
      while (a > 0 && H + lines[a - 1].h * r[a - 1] <= room) H += lines[--a].h * r[a];
      const y = new Array(c + 1);
      let top = box.y + (box.h - H) / 2;
      for (let j = a; j <= c; j++) {
        y[j] = top + (lines[j].h * r[j]) / 2;
        top += lines[j].h * r[j];
      }
      for (let j = a - 1; j >= 0; j--) y[j] = y[j + 1] - (lines[j + 1].h * r[j + 1]) / 2 - (lines[j].h * r[j]) / 2; // above the box
      return { a, c, y, r };
    });
    const lineOf = new Array(items.length);
    lines.forEach((ln, j) => ln.items.forEach(n => (lineOf[n] = j)));
    return { lines, states, lineOf, starts: lines.map(ln => lands[ln.first]), bottom: box.y + box.h };
  }
  /**
   * Where line j is at scene time t: { y (its centre), r (its scale), alpha, moving } — between the state before the
   * current line began and the state after it, over TURN seconds; null when it is not on the page.
   */
  function lineAt(P, j, c, t) {
    const S1 = P.states[c],
      e = c > 0 ? clamp((t - P.starts[c]) / TURN) : 1;
    const inNew = j >= S1.a && j <= c;
    if (e >= 1) return inNew ? { y: S1.y[j], r: S1.r[j], alpha: 1, moving: false } : null;
    const S0 = P.states[c - 1];
    if (j === c) {
      // the new line rises from just under the line before it (where the old page would have put it) with the page
      // (never under the box: there it rises in place)
      const below = Math.min(S0.y[c - 1] + (P.lines[c - 1].h * S0.r[c - 1]) / 2 + P.lines[c].h / 2, P.bottom - P.lines[c].h / 2),
        k = ease.ioCubic ? ease.ioCubic(e) : e;
      return { y: lerp(below, S1.y[c], k), r: 1, alpha: 1, moving: false };
    }
    const inOld = j >= S0.a && j <= c - 1;
    if (!inNew && !inOld) return null;
    const k = ease.ioCubic ? ease.ioCubic(e) : e;
    return {
      y: lerp(S0.y[j], S1.y[j], k),
      r: lerp(S0.r[j], S1.r[j], k),
      alpha: inNew && inOld ? 1 : inNew ? k : 1 - k,
      moving: true,
      settle: inNew ? { y: S1.y[j], r: S1.r[j] } : null,
      leaving: !inNew,
    };
  }
  /** The colour a word reads in on its accent bar: the ink, white or near-black — whichever contrasts most with the bar. */
  function onAccent(ink, bar) {
    const c = R.type.contrast;
    return [ink, '#ffffff', '#16130e'].reduce((best, x) => (c(x, bar) > c(best, bar) ? x : best));
  }

  /** Draw a kinetic block (blocks.js 'kinetic' → here). */
  function draw(ctx, S, spec, box) {
    const L = layoutOf(ctx, S, spec, box),
      style = spec.style || 'pop',
      t = S.t,
      gr = S.style && typeof S.style.grounds === 'function' ? S.style.grounds(S) : null,
      P = L.P;
    let col = spec.color != null ? R.blocks.color(S, spec.color) : S.ink,
      acc = R.blocks.color(S, spec.accent != null ? spec.accent : 'accent');
    if (gr && gr.length && R.type.legible) {
      // a style that names the colours behind its stage (neon's sky) has the words made legible on them: the type 4.5 : 1,
      // the accent 3 : 1 (large type) — a colour that already reads is kept as it is
      const away = R.type.contrast(gr[0], '#000000') > R.type.contrast(gr[0], '#ffffff') ? '#000000' : '#ffffff';
      col = R.type.legible(col, gr, 4.5, away);
      acc = R.type.legible(acc, gr, 3.2, away);
    }
    if (!L.items.length) return;
    // the line being said: the line of the last word that has landed (nothing before the first word)
    let last = -1;
    for (let n = 0; n < L.items.length; n++) if (t >= L.lands[n]) last = n;
    if (last < 0) return;
    const c = P.lineOf[last],
      cx = box.x + box.w / 2,
      g = R.motion ? R.motion.sigIn(S) : null,
      inkOnBar = onAccent(col, acc);
    // slam: an emphasised word that lands jolts the page — a short decaying shake, the same on every render
    let jolt = 0;
    if (style === 'slam')
      L.items.forEach((it, n) => {
        if (!it.em || n > last || P.lineOf[n] < P.states[c].a) return;
        const d = t - (L.lands[n] + DUR.slam);
        if (d >= 0 && d < 0.3) jolt += Math.sin(d * 70) * Math.exp(-d * 16) * it.scale * JOLT;
      });
    ctx.save();
    if (jolt) ctx.translate(0, jolt);
    // the accent behind a word, drawn in the word's own frame (x, y its centre; w × size its box; k how far it is in):
    // a bar of the accent under an emphasised word (the word then in the colour that reads on it), a rule under a
    // stressed one
    const accent = (it, x, y, w, size, k) => {
      if (!(it.em || it.stress) || k <= 0) return;
      ctx.save();
      ctx.fillStyle = acc;
      const grow = clamp(k * 1.6);
      if (it.em) {
        // the bar spans the letters' height and leaves the line's air above and below it free
        const padX = size * 0.14,
          bw = (w + 2 * padX) * grow;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(x - w / 2 - padX, y - size * 0.5, bw, size * 1.02, size * 0.1);
        else ctx.rect(x - w / 2 - padX, y - size * 0.5, bw, size * 1.02);
        ctx.fill();
      } else ctx.fillRect(x - w / 2, y + size * 0.5, w * grow, Math.max(3, size * 0.05));
      ctx.restore();
    };
    const lo = Math.max(0, Math.min(P.states[c].a, c > 0 ? P.states[c - 1].a : 0));
    for (let j = lo; j <= c; j++) {
      const at = lineAt(P, j, c, t);
      if (!at || at.alpha <= 0) continue;
      for (const n of P.lines[j].items) {
        if (n > last) continue;
        const it = L.items[n],
          Q = L.at[n],
          // the word as this line is now: scaled about the box's middle by the line's recession
          x = cx + (Q.x - cx) * at.r,
          size = Q.size * at.r,
          w = Q.w * at.r,
          dur = style === 'type' ? Math.max(0.12, Math.min(0.6, it.t1 - it.t0)) : DUR[style],
          k = R.blocks.pop(S, L.lands[n], dur), // on the signature's clock (its tempo, its twos)
          o = {
            size,
            minSize: size,
            maxWidth: w * 1.04 + 4,
            maxLines: 1,
            weight: it.em || it.stress ? 900 : L.weight,
            lineHeight: 1.14,
            color: it.em ? inkOnBar : col,
            box,
            block: 'kinetic',
          };
        // the wave keeps running through a settled line: a slow bob, phased along the line
        const bob = style === 'wave' ? Math.sin(t * 2.6 - Q.x * 0.008 - j * 0.9) * size * 0.035 : 0,
          y = at.y + bob;
        if (at.moving) {
          // a line making room: drawn as it travels with the QA muted (a leaving one clipped to the box), its place
          // reported where it settles
          if (at.settle) {
            const sx = cx + (Q.x - cx) * at.settle.r,
              ss = Q.size * at.settle.r;
            R.blocks.text(ctx, S, it.text, sx, at.settle.y + bob, Object.assign({}, o, { size: ss, minSize: ss, maxWidth: Q.w * at.settle.r * 1.04 + 4, alpha: 0 }));
          }
          muted(() => {
            ctx.save();
            if (at.leaving) {
              ctx.beginPath();
              ctx.rect(box.x - 40, box.y, box.w + 80, box.h + 40);
              ctx.clip();
            }
            ctx.globalAlpha *= at.alpha;
            accent(it, x, y, w, size, 1);
            R.blocks.text(ctx, S, it.text, x, y, o);
            ctx.restore();
          });
          continue;
        }
        const settled = k >= 1;
        if (settled && style !== 'type') {
          accent(it, x, y, w, size, 1);
          R.blocks.text(ctx, S, it.text, x, y, o);
          continue;
        }
        if (style === 'type') {
          const typed = k >= 1 ? it.text.length : Math.max(1, Math.ceil(it.text.length * k)),
            str = it.text.slice(0, typed),
            left = x - w / 2;
          accent(it, x, y, w, size, typed / it.text.length);
          if (typed >= it.text.length && settled) {
            R.blocks.text(ctx, S, it.text, x, y, o);
          } else {
            R.blocks.text(ctx, S, it.text, x, y, Object.assign({}, o, { alpha: 0 })); // where it lands, for the QA
            muted(() => R.blocks.text(ctx, S, str, left, y, Object.assign({}, o, { align: 'left', maxWidth: w * 1.04 + 4 })));
          }
          // the cursor: after the last letter while the word is typed, blinking after the last word said until the next
          if (n === last && (k < 1 || Math.floor(t * 2.4) % 2 === 0)) {
            const cw = Math.max(6, size * 0.09),
              xc = left + L.measure(str, size) + size * 0.08;
            ctx.save();
            ctx.fillStyle = it.em ? inkOnBar : acc;
            ctx.fillRect(xc, y - size * 0.5, cw, size);
            ctx.restore();
          }
          continue;
        }
        R.blocks.text(ctx, S, it.text, x, y, Object.assign({}, o, { alpha: 0 })); // the place it lands, for the QA
        muted(() => {
          ctx.save();
          ctx.translate(x, y);
          let a = 1;
          if (style === 'pop' || style === 'stack') {
            const cc = g ? R.motion.shape(k, g) : ease.outBack(k),
              s = lerp(style === 'stack' ? 0.2 : 0.4, 1, cc);
            if (style === 'stack') ctx.scale(s, lerp(0.7, 1, cc));
            else ctx.scale(s, s);
            a = clamp(k * 3);
          } else if (style === 'slam') {
            const cc = ease.outExpo ? ease.outExpo(k) : 1 - Math.pow(1 - k, 4),
              // from twice its size (an emphasised word from 2.6×) — but never from outside the frame
              far = Math.min(x / (w / 2), (S.W - x) / (w / 2), y / (size * 0.57), (S.H - y) / (size * 0.57)),
              s = lerp(Math.max(1, Math.min(it.em ? 2.6 : 2, far)), 1, cc);
            ctx.scale(s, s);
            a = clamp(k * 4);
          } else if (style === 'wave') {
            const cc = ease.outCubic(k);
            ctx.translate(0, (1 - cc) * size * 0.9);
            a = clamp(k * 1.8);
          } else if (style === 'split') {
            const cc = g ? R.motion.shape(k, g) : ease.outCubic(k),
              dx = (1 - cc) * Math.max(160, w * 1.2),
              hh = size * 0.62,
              ww = w / 2 + size;
            ctx.globalAlpha *= clamp(k * 2.5);
            accent(it, 0, 0, w, size, cc);
            for (const half of [-1, 1]) {
              ctx.save();
              ctx.beginPath();
              ctx.rect(-ww, half < 0 ? -hh : 0, ww * 2, hh);
              ctx.clip();
              R.blocks.text(ctx, S, it.text, half < 0 ? -dx : dx, 0, Object.assign({}, o, { alpha: null }));
              ctx.restore();
            }
            ctx.restore();
            return;
          }
          ctx.globalAlpha *= a;
          accent(it, 0, 0, w, size, k);
          R.blocks.text(ctx, S, it.text, 0, 0, o);
          ctx.restore();
        });
      }
    }
    ctx.restore();
  }

  /** Build-time problems of one kinetic spec (blocks.js 'kinetic' check, and the scene key). */
  function check(spec, fail) {
    for (const k of Object.keys(spec)) {
      if (KEYS.includes(k)) continue;
      if (SPELL[k]) fail(`\`${k}\`: ${SPELL[k]}`);
      else fail(`unknown key '${k}' — kinetic type takes ${KEYS.filter(x => x !== 'type').join(', ')}`);
    }
    if (spec.style != null && !STYLES[spec.style])
      fail(`style ${quote(spec.style)} is not a kinetic style — use ${Object.keys(STYLES).map(quote).join(', ')}`);
    if (spec.emphasis != null && !(Array.isArray(spec.emphasis) && spec.emphasis.every(a => typeof a === 'string' && a[0] === '@')))
      fail(
        `emphasis must be a list of word anchors such as ['@float', '@water'] — got ${quote(spec.emphasis)} (or star the words in the say: *float*)`,
      );
    if (spec.beat != null && ![true, false, 'beat', 'half', 'bar'].includes(spec.beat))
      fail(`beat must be true, 'beat', 'half' or 'bar' — got ${quote(spec.beat)}`);
    if (spec.size != null && !(typeof spec.size === 'number' && spec.size >= 40 && spec.size <= 300))
      fail(`size is the largest type size in px, 40–300 — got ${quote(spec.size)}`);
    if (spec.stress != null && typeof spec.stress !== 'boolean') fail(`stress must be true or false — got ${quote(spec.stress)}`);
    if (spec.captions != null && typeof spec.captions !== 'boolean')
      fail(`captions must be true (keep the caption chip) or false — got ${quote(spec.captions)}`);
  }

  // ── automatic acting ───────────────────────────────────────────────────
  /**
   * The rules `actor: { act: 'auto' }` acts the say by — data, in priority order (an earlier rule wins a moment two
   * rules want). Each makes gestures: { pose, at (a word index), hold (seconds at least), until (a word index whose end
   * it lasts to) }.
   *   words     the word (lower case, punctuation off) triggers it
   *   sentence  the sentence ends in this mark: from its first word to its last
   *   starred   an emphasised word (*starred* in the say; a kinetic block's emphasis: anchors are for the type only)
   *   list      the items of a list: ordinals (first, second, then, finally…) or a series "a, b and c" — counted off
   */
  const ACT = {
    lead: 0.25, // a gesture starts this long before its word
    hold: 1.2, // and lasts at least this long
    gap: 0.6, // the actor goes back to idle when the next gesture is further away than this
    rules: [
      { id: 'greeting', pose: 'wave', words: ['hi', 'hello', 'hey', 'welcome', 'greetings', 'howdy', 'bye', 'goodbye'], hold: 1.6 },
      { id: 'list', poses: ['count1', 'count2', 'count3'], fallback: 'point', list: true, hold: 0.9 },
      { id: 'question', pose: 'think', sentence: '?' },
      { id: 'exclamation', pose: 'wow', sentence: '!' },
      { id: 'emphasis', pose: 'wow', starred: true, hold: 1 },
      { id: 'pointing', pose: 'point', words: ['you', 'your', 'youre', 'yours', 'yourself', 'this', 'these', 'here', 'look', 'see'] },
    ],
    ordinals: ['first', 'firstly', 'second', 'secondly', 'third', 'thirdly', 'fourth', 'then', 'next', 'finally', 'lastly'],
  };
  const bare = w =>
    String(w)
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]/gu, '');

  /**
   * The pose track for a scene's words — [[time, pose], …] in scene-local seconds, starting [0, 'idle']. words: [{ w, t0,
   * t1 }] (stars mark emphasis); poses: the names the style's character knows. A pure function.
   */
  function act(words, poses, o = {}) {
    const has = p => !poses || poses.includes(p),
      W = marked(words),
      keys = W.map(w => bare(w.text)),
      lead = o.lead == null ? ACT.lead : o.lead,
      gestures = [];
    // sentences: [first, last] word indices
    const sentences = [];
    let s0 = 0;
    W.forEach((w, n) => {
      if (STOP.test(w.text) || n === W.length - 1) {
        sentences.push([s0, n]);
        s0 = n + 1;
      }
    });
    // list items: ordinals, and series of three or more comma-separated items ("red, green, and blue")
    const items = new Set();
    keys.forEach((k, n) => ACT.ordinals.includes(k) && items.add(n));
    for (const [a, b] of sentences) {
      const segs = [];
      let c = a;
      for (let n = a; n <= b; n++)
        if (CLAUSE.test(W[n].text) || n === b) {
          segs.push([c, n]);
          c = n + 1;
        }
      if (segs.length < 3) continue;
      const lastSeg = segs[segs.length - 1],
        joined = ['and', 'or'].includes(keys[lastSeg[0]]) || /,$/.test(W[segs[segs.length - 2][1]].text);
      if (!joined) continue;
      segs.forEach(([x, y], j) => {
        if (j === 0)
          items.add(y); // the first item is the first segment's last word ("Ice is cold,")
        else {
          let m = x;
          while (m < y && ['and', 'or'].includes(keys[m])) m++;
          items.add(m);
        }
      });
    }
    ACT.rules.forEach((r, pri) => {
      const hold = r.hold == null ? ACT.hold : r.hold;
      if (r.words)
        keys.forEach((k, n) => {
          if (r.words.includes(k) && has(r.pose)) gestures.push({ pri, pose: r.pose, at: n, hold });
        });
      if (r.sentence)
        for (const [a, b] of sentences)
          if (W[b].text.replace(/["'”’)]+$/, '').endsWith(r.sentence) && has(r.pose)) gestures.push({ pri, pose: r.pose, at: a, until: b, hold });
      if (r.starred) W.forEach((w, n) => w.em && has(r.pose) && gestures.push({ pri, pose: r.pose, at: n, hold }));
      if (r.list) {
        let c = 0;
        [...items]
          .sort((x, y) => x - y)
          .forEach(n => {
            const want = r.poses[c++ % r.poses.length];
            const pose = has(want) ? want : has(r.fallback) ? r.fallback : null;
            if (pose) gestures.push({ pri, pose, at: n, hold });
          });
      }
    });
    // each gesture as a span [a, b) of scene time; walk them in time, an earlier rule winning an overlap
    const spans = gestures
      .map(g => ({
        pri: g.pri,
        pose: g.pose,
        a: Math.max(0, W[g.at].t0 - lead),
        b: Math.max(W[g.at].t0 - lead + g.hold, g.until != null ? W[g.until].t1 : -Infinity),
      }))
      .sort((x, y) => x.a - y.a || x.pri - y.pri);
    const kept = [];
    for (const sp of spans) {
      const prev = kept[kept.length - 1];
      if (!prev || sp.a >= prev.b) kept.push(sp);
      else if (sp.pose === prev.pose)
        prev.b = Math.max(prev.b, sp.b); // the same gesture again: held on
      else if (sp.pri < prev.pri || (sp.pri === prev.pri && sp.a - prev.a >= 0.3)) {
        // a stronger rule cuts in, or the same rule's next moment (a list's next item) takes over: the one before ends
        // there (or goes, if it had hardly begun)
        if (sp.pri < prev.pri && sp.a - prev.a < 0.5) kept.pop();
        else prev.b = sp.a;
        kept.push(sp);
      } else if (sp.b - prev.b >= 0.5) {
        // a weaker one waits for the stronger to finish, if enough of it is left
        sp.a = prev.b;
        kept.push(sp);
      }
    }
    const track = [[0, 'idle']];
    kept.forEach((sp, n) => {
      const nx = kept[n + 1];
      const a = +sp.a.toFixed(3);
      if (a <= 0 && track.length === 1) track[0][1] = sp.pose;
      else if (track[track.length - 1][1] !== sp.pose) track.push([a, sp.pose]);
      if (!nx || nx.a - sp.b > (o.gap == null ? ACT.gap : o.gap)) track.push([+sp.b.toFixed(3), 'idle']);
    });
    return track;
  }

  // ── lip-sync ───────────────────────────────────────────────────────────
  /**
   * The mouth for a voice frame: amp 0…1 (level against the recording's loud speech), cen the spectral centroid in Hz.
   * Quiet → closed; a dark sound (centroid under 1100 Hz: oo, oh, w) → round; a bright one (over 2300 Hz: ee, s, t) →
   * wide; else open. `open` grows with the level.
   */
  function visemeOf(amp, cen) {
    if (!(amp >= 0.1)) return { shape: 'closed', open: 0 };
    const open = clamp((amp - 0.1) / 0.6);
    if (cen > 0 && cen < 1100) return { shape: 'round', open };
    if (cen > 2300) return { shape: 'wide', open };
    return { shape: 'open', open };
  }
  /**
   * The mouth from the letters alone (no audio): a word's letters share its time, a vowel opens the mouth (a → open,
   * e i y → wide, o u w → round) on a sine over its letter, m b p close it. t is scene-local; null outside the words.
   */
  const LETTER = { a: 'open', e: 'wide', i: 'wide', y: 'wide', o: 'round', u: 'round', w: 'round' };
  function visemeLetters(words, t) {
    for (let n = 0; n < words.length; n++) {
      const w = words[n];
      if (t < w.t0 || t >= w.t1) continue;
      const l = bare(w.w).replace(/\d/g, '') || 'a',
        u = ((t - w.t0) / Math.max(1e-6, w.t1 - w.t0)) * l.length,
        c = l[Math.min(l.length - 1, Math.floor(u))],
        f = u - Math.floor(u);
      if ('mbp'.includes(c)) return { shape: 'closed', open: 0 };
      if (LETTER[c]) return { shape: LETTER[c], open: 0.35 + 0.65 * Math.sin(Math.PI * f) };
      return { shape: 'open', open: 0.25 };
    }
    return null;
  }
  /**
   * espeak-ng's phonemes (`reely narrate` aligns them: tools/align.py) → the mouth: [shape, open, consonant] — closed for
   * p b m, the lower lip on the teeth for f v, the teeth for s z S Z tS dZ T D, rounded lips for the back vowels and w,
   * spread lips for the front vowels, open for the open ones. A diphthong is two shapes over its two halves.
   */
  const PHONES = (() => {
    const out = {},
      put = (list, v) => list.split(' ').forEach(p => (out[p] = v));
    put('p b m', ['closed', 0, null]);
    put('f v', ['open', 0.1, 'fv']);
    put('s z S Z tS dZ T D', ['wide', 0.12, 'teeth']);
    put('t d n l r k g N h x ? j', ['open', 0.22, null]);
    put('w W', ['round', 0.15, null]);
    put('u: U u U@ O: O 0 o@ O@ o', ['round', 0.5, null]);
    put('i: i I I2 I# e E e@ eI i@ i@3 E2 E3', ['wide', 0.5, null]);
    put('a A: A@ a# @ @L @2 @5 V 3: 3 aa a2', ['open', 0.75, null]);
    out.aI = [['open', 0.8, null], ['wide', 0.45, null]];
    out.aU = [['open', 0.8, null], ['round', 0.45, null]];
    out.oU = out['@U'] = [['open', 0.5, null], ['round', 0.45, null]];
    out.OI = [['round', 0.55, null], ['wide', 0.4, null]];
    out.eI = [['wide', 0.5, null], ['wide', 0.35, null]];
    out['U@'] = [['round', 0.45, null], ['open', 0.5, null]];
    return out;
  })();
  /** The table entry of a phoneme (its stress and length marks dropped when the whole name is not known). */
  const phoneOf = p => PHONES[p] || PHONES[String(p).replace(/[',%=]/g, '')] || PHONES[String(p).replace(/[^A-Za-z@:]/g, '')] || ['open', 0.4, null];
  /**
   * The mouth from the phonemes at scene time t: { shape, open, cons } (cons: 'fv' | 'teeth' | null), or null outside them.
   * The lips lead the sound by 30 ms; `level` (0…1, the voice's loudness there; null without audio) opens a vowel as wide
   * as the voice is loud, else a vowel opens on a sine over its length.
   */
  function visemePhone(phones, t, level) {
    const u = t + 0.03;
    let lo = 0,
      hi = phones.length - 1;
    while (lo <= hi) {
      const m = (lo + hi) >> 1;
      if (phones[m].t1 <= u) lo = m + 1;
      else if (phones[m].t0 > u) hi = m - 1;
      else {
        const ph = phones[m],
          f = (u - ph.t0) / Math.max(1e-6, ph.t1 - ph.t0),
          e = phoneOf(ph.p),
          [shape, base, cons] = Array.isArray(e[0]) ? e[f < 0.5 ? 0 : 1] : e,
          vowel = base >= 0.35,
          open = !vowel ? base : level != null ? base * (0.45 + 0.75 * level) : base * (0.55 + 0.45 * Math.sin(Math.PI * f));
        return { shape, open: clamp(open), cons, phone: ph.p };
      }
    }
    return null;
  }
  /** The scene's speaking spans (gaps under 0.3 s bridged): the mouth moves inside them and rests outside. */
  function speaking(words) {
    const out = [];
    for (const w of words) {
      const last = out[out.length - 1];
      if (last && w.t0 - last[1] < 0.3) last[1] = Math.max(last[1], w.t1);
      else out.push([w.t0, w.t1]);
    }
    return out;
  }
  /**
   * S.mouth for scene S: t (scene-local) → the viseme, or null while the scene is silent. With window.__VOICE__ the
   * level and centroid at that instant (averaged over ±1 hop); without, the letters.
   */
  function mouthOf(S) {
    const words = S.words,
      spans = speaking(words),
      voice = root.__VOICE__,
      phones = S.phones || [];
    const levelAt = t => {
      if (!(voice && voice.amp)) return null;
      const k = Math.round((S.start + t) / voice.hop);
      let a = 0,
        m = 0;
      for (let j = k - 1; j <= k + 1; j++)
        if (j >= 0 && j < voice.amp.length) {
          a += voice.amp[j];
          m++;
        }
      return m ? clamp((a / m / 99 - 0.1) / 0.6) : 0;
    };
    return t => {
      let on = false;
      for (const sp of spans) if (t >= sp[0] - 0.04 && t < sp[1] + 0.06) on = true;
      if (!on) return null;
      if (phones.length) return visemePhone(phones, t, levelAt(t)) || { shape: 'closed', open: 0.05, cons: null };
      if (voice && voice.amp) {
        const k = Math.round((S.start + t) / voice.hop),
          n = voice.amp.length;
        let a = 0,
          c = 0,
          m = 0;
        for (let j = k - 1; j <= k + 1; j++)
          if (j >= 0 && j < n) {
            a += voice.amp[j];
            c += voice.cen[j];
            m++;
          }
        return m ? visemeOf(a / m / 99, (c / m) * (voice.cenStep || 50)) : { shape: 'closed', open: 0 };
      }
      return visemeLetters(words, t) || { shape: 'closed', open: 0 };
    };
  }

  // ── the extension ──────────────────────────────────────────────────────
  /** The kinetic spec of scene `sc`: its block's, or its scene key's ('slam' → { style: 'slam' }); null without. */
  const keySpec = v =>
    v == null || v === false
      ? null
      : typeof v === 'string'
        ? { type: 'kinetic', style: v }
        : v && typeof v === 'object'
          ? Object.assign({ type: 'kinetic' }, v)
          : v;
  const blocksOf = sc => (Array.isArray(sc.blocks) ? sc.blocks : sc.block ? [sc.block] : []);
  /**
   * The scene key is shorthand for a block: Reel.video folds `kinetic: 'slam'` into the scene's blocks (after its own
   * `block`) before anything reads the video, so the build's checks, the anchor audit and the player see one block.
   * A value that is neither a style name nor an object stays where it is, for validate() to name.
   */
  const video = R.video;
  R.video = def => {
    if (def && Array.isArray(def.scenes))
      def.scenes.forEach(sc => {
        if (!sc || typeof sc !== 'object' || sc.kinetic == null) return;
        const own = keySpec(sc.kinetic);
        if (!own || typeof own !== 'object') return;
        sc.blocks = blocksOf(sc).concat([own]);
        delete sc.kinetic;
      });
    return video(def);
  };

  R.extend({
    id: 'kinetic',
    order: 35,
    about:
      "kinetic type and acting — a `kinetic` block (or scene key) sets the say's words as moving type on their narration timings (pop slam type wave stack split; *emphasis*, stress measured in the voice, beat snapping; the captions step aside); `actor: { act: 'auto' }` acts the say by rules (think wow point wave count) and `lips` moves the mouth with the voice",
    keys: { scene: ['kinetic'], video: [], meta: ['narration'] },
    catalog: [
      {
        title:
          "Kinetic type (`block: { type: 'kinetic', style }` or a scene's `kinetic: 'slam'`; the scene shows no captions unless the block says `captions: true`)",
        columns: ['style', 'how a word arrives'],
        rows: Object.keys(STYLES).map(k => [k, STYLES[k]]),
      },
      {
        title:
          "Acting rules (`actor: { act: 'auto' }`: the pose track from the say, earlier rules win; a gesture starts 0.25 s before its word, lasts 1.2 s at least, and the actor rests in idle when the next is over 0.6 s away; `pose:` written on the actor wins)",
        columns: ['rule', 'when', 'pose'],
        rows: ACT.rules.map(r => [
          r.id,
          r.words
            ? `a word: ${r.words.join(' ')}`
            : r.sentence
              ? `a sentence ending in ${r.sentence} (its first word to its last)`
              : r.starred
                ? 'an emphasised (*starred*) word'
                : `a list's items: ${ACT.ordinals.slice(0, 6).join(' ')}…, or a series "a, b and c"`,
          r.pose || `${r.poses.join(' · ')} in turn (${r.fallback} where the style has none)`,
        ]),
      },
      {
        title: "Lip-sync visemes (`actor: { lips: true }`, the default with act: 'auto', and a realistic person's `lips: true`; between words the mouth is the pose's; a vowel opens as wide as the voice is loud)",
        columns: ['viseme', 'from the phonemes (`reely narrate` aligns them; first choice)', 'with audio (level, spectral centroid)', 'without audio (letters)'],
        rows: [
          ['closed', 'p b m', 'level under 0.1', 'm b p'],
          ['round', 'u: U O: w, and the round half of oU aU OI', 'centroid under 1100 Hz', 'o u w'],
          ['wide', 'i: I e E eI; s z S Z tS dZ T D on the teeth', 'centroid over 2300 Hz', 'e i y'],
          ['open', 'a A: @ V 3: aI; f v (lower lip on the teeth) and the other consonants a little', 'anything else, as wide as the voice is loud', 'a (and, a little, every other letter)'],
        ],
      },
    ],
    boot(env) {
      (env.video.scenes || []).forEach((sc, i) => {
        if (!sc || typeof sc !== 'object') return;
        const kin = (sc.blocks || []).filter(b => b && b.type === 'kinetic');
        if (kin.length && !kin.some(b => b.captions === true)) R.internals.captionsOff(i); // the type is the caption
      });
    },
    scene(S) {
      const a = S.def.actor;
      if (!a || typeof a !== 'object') return;
      if (a.act === 'auto' && !Array.isArray(a.pose) && typeof a.pose !== 'string') {
        const st = R.internals.styleOf(S.i, 0) || {},
          poses = st.character && st.character.poses ? Object.keys(st.character.poses) : null;
        a.pose = act(S.words, poses);
      }
      if (a.lips === true || (a.lips == null && a.act === 'auto')) S.mouth = mouthOf(S);
    },
    validate(video, env) {
      const out = [];
      (video.scenes || []).forEach((sc, i) => {
        if (!sc || typeof sc !== 'object') return;
        const where = `scene ${i + 1}`,
          own = keySpec(sc.kinetic),
          kin = blocksOf(sc).filter(b => b && b.type === 'kinetic');
        if (sc.kinetic != null && sc.kinetic !== false && !(own && typeof own === 'object'))
          out.push(`${where} kinetic: a style name such as 'slam' or { style, emphasis, beat, … } — got ${quote(sc.kinetic)}`);
        if (own && typeof own === 'object') {
          check(own, m => out.push(`${where} kinetic: ${m}`));
          kin.push(own);
        }
        const N = env.narration;
        if (kin.length || (sc.actor && (sc.actor.act != null || sc.actor.lips))) {
          const what = kin.length ? 'kinetic type sets' : 'the actor acts';
          if (sc.say == null)
            out.push(`${where}: ${what} the words the scene says, and it has no \`say\` — add the sentence (say: '…') and run \`reely narrate\``);
          else if (!N || !N.scenes || !N.scenes[i])
            out.push(
              `${where}: ${what} the narration's words on their timings, and this video has no narration manifest — run \`reely narrate\` (--estimate without a voice) and set //@narration <name>.narration.json`,
            );
        }
        for (const b of kin)
          if (b.beat && b.beat !== false && !(R.beats && typeof R.beats.has === 'function' && R.beats.has()))
            out.push(
              `${where} kinetic.beat: this video has no beat grid to land the words on — remove beat, or give the music one (the generative score has one; a //@music file= needs //@beats)`,
            );
        const a = sc.actor;
        if (a && typeof a === 'object') {
          if (a.act != null && a.act !== 'auto' && a.act !== false)
            out.push(`${where} actor.act: 'auto' (act the say by the rules) or false — got ${quote(a.act)}`);
          if (a.lips != null && typeof a.lips !== 'boolean')
            out.push(`${where} actor.lips: true (the mouth moves with the narration) or false — got ${quote(a.lips)}`);
        }
      });
      return out;
    },
    /** record.py's scene cache: the voice the mouths and the stress read, and the grid a beat-snapped block lands on. */
    fingerprint() {
      const v = R._video;
      if (
        !v ||
        !(v.scenes || []).some(
          sc =>
            sc &&
            typeof sc === 'object' &&
            (sc.kinetic || blocksOf(sc).some(b => b && b.type === 'kinetic') || (sc.actor && (sc.actor.act || sc.actor.lips))),
        )
      )
        return '';
      const voice = root.__VOICE__;
      let h = 2166136261;
      if (voice && voice.amp) for (const list of [voice.amp, voice.cen]) for (const x of list) h = Math.imul(h ^ (x & 255), 16777619);
      const g = R.beats && R.beats.has && R.beats.has() ? R.beats.grid : null;
      return JSON.stringify(['kinetic', (h >>> 0).toString(16), g ? [g.tempo, g.offset, (g.beats || []).length] : null]);
    },
  });

  R.kinetic = {
    STYLES,
    ACT,
    LH,
    EM,
    envelope,
    STRESS,
    marked,
    fit,
    place,
    landTimes,
    stressOf,
    act,
    visemeOf,
    visemeLetters,
    PHONES,
    phoneOf,
    visemePhone,
    speaking,
    mouthOf,
    draw,
    check,
    layoutOf,
    poster,
    lineAt,
    SMALL,
    SMALLS,
    FILL,
    RECEDE,
    TURN,
  };
})(typeof window !== 'undefined' ? window : globalThis);
