/*!
 * blocks.js — Reel block library
 * ─────────────────────────────────────────────────────────────────────────────
 * The patterns explanation scenes repeat, as parameterised blocks. A scene
 * names a block instead of hand-writing canvas code:
 *
 *   { bg: 'day', title: 'Blue light *scatters* most', say: 'Blue light scatters five times more than red.',
 *     block: { type: 'graph', data: [{ label: 'red', value: 1 }, { label: 'blue', value: 4.9 }], unit: '×', at: '@scatters' } }
 *
 * Every block draws through the active style's brushes (S.paint) and the
 * object library (objects.js), takes its colours from the active palette, lays
 * itself out inside the scene's stage (S.stage — the frame between the title
 * and the captions, clear of the areas TikTok / Reels cover) and reports its
 * boxes to the layout QA. `draw(ctx, S)` on the scene remains the escape hatch
 * and runs after the blocks.
 *
 * Shared parameters (every block) — the list the catalog prints is SHARED, below
 *   at        when its entrance STARTS: seconds into the scene, or a word anchor such as '@scatters' (default 1.0).
 *             An `at` that resolves to 0 or less means: fully there on the scene's first frame, no entrance.
 *   land      when its entrance ENDS, instead of `at`: the block starts its entrance length earlier (see `lands` below)
 *   enter     'pop' (default) | 'none': there from the scene's first frame, whatever `at` says — `at` / `land` then
 *             time only what happens inside the block (staggered items, a badge, the lens, the count, the highlight)
 *   stagger   seconds between its items when they carry no `at` of their own
 *   title     a small heading above the block
 *   slot      which part of the stage it takes: 'full' (default) | 'top' | 'bottom' | 'left' | 'right'
 *   box       { x, y, w, h } — an explicit rectangle instead of a slot
 * Items (steps, events, sides, layers, data points) accept `at` and `land` too, so each one can land on its own word.
 * In a `//@loop on` video a block that gives no `at`, `land` or `enter` is there from the first frame.
 * Colours: a palette list index 0…5, 'accent', 'ink', 'white', or a literal '#rrggbb'.
 *
 * The catalog in CLAUDE.md is generated from the definitions below:  reely catalog
 */
(function (root) {
  'use strict';
  const R = (root.Reel = root.Reel || {});
  const { clamp, lerp, ease, pts, PI, TAU } = R;
  const types = {};
  const PLATE = 'rgba(22,24,36,.88)',
    PLATE_INK = '#ffffff';

  // ── shared helpers ───────────────────────────────────────────────────────
  /** A palette colour by role: index, 'accent' | 'ink' | 'white', a literal, or (undefined) the i-th list colour. */
  function color(S, c, i = 0) {
    const pal = S.pal || {},
      list = pal.list || pal.colors || ['#888888'];
    if (c == null) return list[i % list.length];
    if (typeof c === 'number') return list[c % list.length];
    if (c === 'ink') return S.ink;
    if (c === 'white') return pal.white || '#ffffff';
    if (c === 'accent') return pal.accent || list[0];
    return c;
  }
  /**
   * The active motion signature (modules/motion.js), or null under //@motion classic — then every entrance below takes
   * exactly the historic code path.
   */
  const sigOf = S => (R.motion ? (S ? R.motion.sigIn(S) : R.motion.sig()) : null);
  /** 0…1 progress of an entrance that starts at t0 (scene-local seconds) — on the signature's clock (its tempo, its twos). */
  const pop = (S, t0, dur = 0.5) => {
    const g = sigOf(S);
    if (paces.length && t0 > -Infinity) dur *= paceAt(S, t0);
    return g ? R.motion.progress(S.t, t0, dur, g) : clamp((S.t - t0) / dur);
  };
  /**
   * What else may set the tempo of an entrance or the size of a block — engine modules push functions here (the tension
   * curve's entrance speed, an audio-reactive scale). Empty in a video that uses neither: the code paths above and in
   * render() are then exactly the classic ones.
   *   paces    fn(S, t0) → a factor on an entrance's length that starts at scene-local t0 (≤ 1: a pace only ever speeds an
   *            entrance up, so a block's `land` is never late)
   *   scalers  fn(S, spec) → a factor on a block's size at S.T, about the centre of its box
   */
  const paces = [],
    scalers = [],
    life = { fn: null }; // life.fn(S, size, i, T0) → { dy, s, rot } | null: a settled figure's idle motion (modules/ambient.js)
  const paceAt = (S, t0) => {
    let k = 1;
    for (const f of paces) k *= Math.min(1, Math.max(0.25, +f(S, t0) || 1));
    return k;
  };
  /** A dot's radius factor at progress k: outBack, or the signature's curve. */
  const grow = k => {
    const g = sigOf();
    return g ? R.motion.grow(k, g) : ease.outBack(k);
  };
  /** The signature's factor on the default stagger between items (1 under classic). */
  const staggerF = S => {
    const g = sigOf(S);
    return g ? g.stagger : 1;
  };
  /**
   * "It was always there." A start time of −∞ makes every entrance that is timed from it complete on any frame:
   * pop(S, PRESENT) is 1, PRESENT + 0.35 is still PRESENT — so a block that is present needs no second code path.
   */
  const PRESENT = -Infinity;
  /** A time the author wrote as the start of an entrance: at the scene's first instant or before it means PRESENT. */
  const startOf = (S, at) => {
    const t = S.at(at);
    return t > 0 ? t : PRESENT;
  };
  /**
   * The start of an entrance of `len` seconds that must be OVER at `land`. Landing at or before the scene's first
   * instant means PRESENT; otherwise the start may well be negative (the entrance is then under way on the first frame
   * and still ends on time). A microsecond early, so the frame AT `land` is settled whatever the rounding.
   */
  const landOf = (S, land, len) => {
    const t = S.at(land);
    return t > 0 ? t - len - 1e-6 : PRESENT;
  };
  const timed = it => !!it && (it.at != null || it.land != null);
  /**
   * The share of its scene by which a block's untimed items have all landed (the viewer then holds the whole picture for
   * the rest of the scene), and the share after which an item lands too late (`reely check` and `reely judge` warn).
   */
  const LAND_BY = 0.55,
    LATE_AFTER = 0.7,
    MIN_STEP = 0.2;
  /** Words a label shares with any sentence: never a reason to land an item on them. */
  const STOP = new Set(
    'the a an and or of to in on at by for from with into onto over under up down out off is are was were be it its this that these those than then as so not no all every each one two'.split(' '),
  );
  const keyOf = w =>
    String(w)
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]/gu, '');
  /**
   * The items' times when the stagger would land the last untimed item after LAND_BY of the scene: an untimed item whose
   * label (or `when`) names a word of the say lands on that word, if it keeps the items in order and lands in time; the
   * others follow on a stagger compressed so the last has landed by LAND_BY (never closer than MIN_STEP apart).
   */
  function paced(S, items, T, times, len) {
    const limit = LAND_BY * S.dur,
      free = items.map((it, i) => (timed(it) ? -1 : i)).filter(i => i >= 0),
      m = free.length,
      step = m > 1 ? Math.max(MIN_STEP, Math.min(times[free[1]] - times[free[0]], (limit - len - T) / (m - 1))) : 0,
      words = S.words || [],
      out = times.slice();
    let prev = -Infinity,
      k = 0;
    items.forEach((it, i) => {
      if (timed(it)) {
        if (out[i] > -Infinity) prev = out[i];
        return;
      }
      const slot = Math.max(T + step * k, prev + MIN_STEP),
        left = m - 1 - k++,
        keys = String((it && (it.label != null ? it.label : it.when)) || '')
          .split(/\s+/)
          .map(keyOf)
          .filter(w => w.length > 2 && !STOP.has(w));
      let best = null;
      for (const w of words) {
        const at = w.t0 - len - 1e-6;
        if (keys.includes(w.key) && at >= T && at >= prev + MIN_STEP && w.t0 + left * MIN_STEP <= limit + 1e-9) {
          best = at;
          break;
        }
      }
      out[i] = best != null ? best : slot;
      prev = out[i];
    });
    return out;
  }
  /**
   * Start time of every item: its own `at` / `land`, else the block's start plus a stagger that fits the scene — and when
   * that would land the last untimed item after LAND_BY of the scene, `paced` times them (the word that names them, or a
   * tighter stagger). A block that writes `stagger` or `land` keeps its arithmetic.
   */
  function itemTimes(S, spec, items, T) {
    const n = items.length,
      f = staggerF(S),
      step = spec.stagger != null ? +spec.stagger : f === 1 ? clamp((S.dur - T - 1.6) / Math.max(1, n), 0.25, 0.8) : f * clamp((S.dur - T - 1.6) / Math.max(1, n), 0.25, 0.8);
    let auto = 0;
    const times = items.map(it => (it && it.at != null ? startOf(S, it.at) : it && it.land != null ? landOf(S, it.land, lengthOf(spec, false, S)) : T + step * auto++));
    if (spec.stagger != null || spec.land != null || !(T > -Infinity) || !auto || !(S.dur > 0)) return times;
    const len = lengthOf(spec, false, S);
    let last = -Infinity;
    items.forEach((it, i) => timed(it) || (last = Math.max(last, times[i])));
    return last + len > LAND_BY * S.dur + 1e-9 ? paced(S, items, T, times, len) : times;
  }
  /**
   * When each item of a block made of items lands (scene-local seconds): [{ item, label, start, lands, share }] — what
   * `reely check` and `reely judge` read to warn of an item that lands after LATE_AFTER of the scene. [] for a block
   * without items or one that is there from the first frame.
   */
  function itemLands(S, spec) {
    const def = types[spec && spec.type];
    if (!def || !def.items) return [];
    const items = def.items(spec) || [],
      { T, ev } = timing(S, spec);
    if (!(T > -Infinity)) return [];
    const len = lengthOf(spec, false, S);
    return itemTimes(S, spec, items, ev(0)).map((t, i) => {
      const it = items[i] || {};
      return { item: i + 1, label: String(it.label != null ? it.label : it.when != null ? it.when : ''), start: t, lands: t + len, share: S.dur > 0 ? (t + len) / S.dur : 0 };
    });
  }
  /**
   * The factor a block's own default delays shrink by in a short beat — the badge after the block, the lens, the count,
   * the highlight: 1 for a scene of 3.5 s or more (Reel.shortScale), so a full-length scene is timed as it always was.
   * By the scene's LENGTH, not S.timeScale: a tightly paced scene of normal length arrives sooner but need not count faster.
   */
  const inner = S => (S && R.shortScale ? R.shortScale(S.dur) : 1);
  /** Seconds one entrance of this block takes — the block's own, or one item's when it is made of items. */
  const lengthOf = (spec, inside, S) => {
    const def = types[spec.type],
      len = def && def.lands ? def.lands(spec, !!inside, inner(S)) : 0.5,
      g = sigOf(S);
    // a slower signature stretches every pop of the entrance (not the offsets between them): counting back from the
    // stretched whole lands it on time or a little early, never late
    return g && g.tempo > 1 ? len * g.tempo : len;
  };
  /**
   * Seconds a block's entrance takes when it has to be over at `land` (scene-local seconds): its main picture, and for
   * a block made of items every item that follows the block's clock. `inside`: the block is already there
   * (`enter: 'none'`) and only what happens in it is timed.
   */
  function entrance(S, spec, land, inside) {
    const def = types[spec.type] || {},
      len = lengthOf(spec, inside, S),
      items = (def.items && def.items(spec)) || [],
      m = items.filter(it => !timed(it)).length; // the items that follow the block's clock
    if (m < 2) return len;
    // The default stagger depends on the start (itemTimes: the items share what is left of the scene) and the start on
    // the stagger. With the end fixed at `land` the two meet at exactly one step — this one.
    const f = staggerF(S);
    let step;
    if (spec.stagger != null) step = +spec.stagger;
    else if (f === 1) step = clamp((S.dur - land + len - 1.6) / (items.length - m + 1), 0.25, 0.8);
    else {
      // the signature scales the fitted step by f: step = f · (dur − T − 1.6) / n with T = land − len − (m − 1) · step
      const den = items.length - f * (m - 1);
      step = den > 0 ? clamp((f * (S.dur - land + len - 1.6)) / den, 0.25 * f, 0.8 * f) : 0.8 * f;
    }
    return len + (m - 1) * step;
  }
  /** True when a part of the block has a time of its own at or before the scene's first instant: it is there before the block is. */
  const early = (S, spec, def) => {
    const here = v => v != null && !(S.at(v) > 0);
    return Object.keys(spec).some(k => /.At$/.test(k) && here(spec[k])) || ((def.items && def.items(spec)) || []).some(it => it && (here(it.at) || here(it.land)));
  };
  const loops = () => (R.meta || root.__VIDEO_META__ || {}).loop === 'on';
  /**
   * When a block exists → { T, ev, present }.
   *   T        the start of its own entrance, scene-local seconds (PRESENT when it is there from the first frame)
   *   ev(d)    the start of something that happens inside it, d seconds into an ordinary entrance: T + d — but with
   *            `enter: 'none'` there is no entrance to wait for, so it is the block's `at` itself (PRESENT without one)
   *   present  true when the block is on the scene's first frame, complete
   */
  function timing(S, spec) {
    // a block timed by its own words (kinetic type): it is there from the first frame, and its words land as they are said
    if (spec.type === 'kinetic') return { T: PRESENT, ev: () => PRESENT, present: true };
    const none = spec.enter === 'none' || (spec.enter == null && spec.at == null && spec.land == null && loops());
    if (none) {
      const E = spec.at != null ? startOf(S, spec.at) : spec.land != null ? landOf(S, spec.land, entrance(S, spec, S.at(spec.land), true)) : PRESENT;
      return { T: PRESENT, ev: () => E, present: true };
    }
    const T = spec.land != null ? landOf(S, spec.land, entrance(S, spec, S.at(spec.land))) : startOf(S, spec.at == null ? 1.0 * (S.timeScale || 1) : spec.at); // the default start comes sooner in a short beat (engine.js shortScale)
    return { T, ev: d => T + d * inner(S), present: T === PRESENT };
  }
  function slotBox(st, slot) {
    const g = 30;
    if (slot === 'top') return { x: st.x, y: st.y, w: st.w, h: (st.h - g) / 2 };
    if (slot === 'bottom') return { x: st.x, y: st.y + (st.h + g) / 2, w: st.w, h: (st.h - g) / 2 };
    if (slot === 'left') return { x: st.x, y: st.y, w: (st.w - g) / 2, h: st.h };
    if (slot === 'right') return { x: st.x + (st.w + g) / 2, y: st.y, w: (st.w - g) / 2, h: st.h };
    return { x: st.x, y: st.y, w: st.w, h: st.h };
  }
  const fmt = (v, decimals = 0) => {
    const s = Math.abs(v).toFixed(decimals),
      [a, b] = s.split('.');
    return (v < 0 ? '−' : '') + a.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (b ? '.' + b : '');
  };

  /**
   * A label. Fits itself to maxWidth / maxLines (shrinking down to minSize), pops in with o.k, and reports its box
   * to the layout QA. Colour defaults to S.ink — the colour the style guarantees to read on the scene background.
   *   o.size 48 · o.font 'display'|'body' · o.weight 700 · o.align 'center'|'left'|'right' · o.color · o.maxWidth
   *   o.maxLines 2 · o.minSize · o.k 0…1 · o.plate true: a dark chip behind the text (always readable) · o.box: the
   *   rectangle the text must stay inside (QA) · *emphasis* words take o.accent
   */
  const FLOOR = { label: 40, note: 34 }; // px: the smallest a label / a note is set while it fits
  function text(ctx, S, str, x, y, o = {}) {
    str = String(str == null ? '' : str);
    const k = o.k == null ? 1 : clamp(o.k),
      size = o.size || 48,
      maxWidth = o.maxWidth || 800,
      maxLines = o.maxLines || 2,
      align = o.align || 'center';
    // The floor of small type: a label is never set under 40 px and a note (the body font) never under 34 px while it
    // still fits that way — a phone shows the frame at a third of its size. A label too long for the floor shrinks on,
    // down to the old floor (62 % of its size, at least 30 px), as it always did.
    const lay = minSize => R.type.layout(ctx, str, { font: o.font || 'display', weight: o.weight || 700, size, maxWidth, maxLines, minSize, lineHeight: o.lineHeight || 1.14, align }),
      low = o.minSize || Math.max(30, size * 0.62),
      floor = o.minSize ? low : Math.max(low, Math.min(size, o.font === 'body' ? FLOOR.note : FLOOR.label));
    let L = lay(floor),
      lines = maxLines;
    if (floor > low && (L.width > maxWidth + 1 || L.lines.length > maxLines)) {
      // o.wrap { size, maxLines }: before it shrinks under the floor, a label of several words may take another line
      // at a size that leaves the lines their room (a chart's label under its bar)
      const W2 = o.wrap && /\s/.test(str.trim()) ? R.type.layout(ctx, str, { font: o.font || 'display', weight: o.weight || 700, size: Math.min(size, o.wrap.size), maxWidth, maxLines: o.wrap.maxLines, minSize: floor, lineHeight: o.wrap.lineHeight || 1.08, align }) : null;
      if (W2 && W2.width <= maxWidth + 1 && W2.lines.length <= o.wrap.maxLines) {
        L = W2;
        lines = o.wrap.maxLines;
      } else L = lay(low);
    }
    // the floor never costs a label its box: lines held larger are taller, and where they would leave the block's
    // rectangle the label shrinks on as before
    const leaves = M => o.box && (y - M.height / 2 < o.box.y - 0.5 || y + M.height / 2 > o.box.y + o.box.h + 0.5);
    if (floor > low && L.size <= floor + 0.01 && leaves(L)) L = lay(low);
    // a label that wrapped onto more lines than its box is tall (a timeline's row in a short 1:1 stage) takes fewer
    // lines instead, at the floor while that fits and under it only when it must
    if (leaves(L) && L.lines.length > 1)
      for (let m = L.lines.length - 1, done = false; m >= 1 && !done; m--)
        for (const min of floor > low ? [floor, low] : [low]) {
          const C = R.type.layout(ctx, str, { font: o.font || 'display', weight: o.weight || 700, size, maxWidth, maxLines: m, minSize: min, lineHeight: o.lineHeight || 1.14, align });
          if (C.width <= maxWidth + 1 && C.lines.length <= m && !leaves(C)) {
            L = C;
            done = true;
            break;
          }
        }
    const px = o.plate ? L.size * 0.42 : 0,
      py = o.plate ? L.size * 0.2 : 0,
      left = align === 'center' ? x - L.width / 2 : align === 'right' ? x - L.width : x,
      bx = { x: left - px, y: y - L.height / 2 - py, w: L.width + 2 * px, h: L.height + 2 * py };
    if (k <= 0 || !str) return bx;
    const col = o.plate ? PLATE_INK : o.color || S.ink;
    R.qa.add({
      kind: 'text',
      scene: S.i,
      text: str.replace(/\*/g, ''),
      x: bx.x,
      y: bx.y,
      w: bx.w,
      h: bx.h,
      size: +L.size.toFixed(1),
      color: R.hex(col),
      plate: !!o.plate,
      settled: k >= 1 && o.alpha == null,
      overflow: L.width > maxWidth + 1 || L.lines.length > lines,
      box: o.box || null,
      block: o.block || null,
      ...(S._composing ? { compose: true } : null),
    }, ctx); // with the context: the QA stores where the label lands under the transform that is active right now
    ctx.save();
    ctx.translate(x, y);
    if (k < 1) {
      const g = sigOf();
      if (g) {
        const s = R.motion.scaleIn(k, 0.72, g),
          dy = R.motion.dyIn(k, g);
        if (dy) ctx.translate(0, dy);
        ctx.scale(s, s);
        ctx.globalAlpha *= R.motion.alphaIn(k, g);
      } else {
        const s = lerp(0.72, 1, ease.outBack(k));
        ctx.scale(s, s);
        ctx.globalAlpha *= clamp(k * 2.2);
      }
    }
    if (o.alpha != null) ctx.globalAlpha *= clamp(o.alpha);
    if (o.plate) {
      R.shapes.roundRect(ctx, bx.x - x, bx.y - y, bx.w, bx.h, Math.min(bx.h / 2, L.size * 0.5));
      ctx.fillStyle = PLATE;
      ctx.fill();
    }
    ctx.font = L.font;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.direction = 'ltr';
    for (const ln of L.lines)
      for (const w of ln.words) {
        ctx.fillStyle = w.em ? (o.plate ? '#ffd84d' : o.accent || col) : col;
        ctx.fillText(w.text, w.x, w.y + L.size * 0.03);
      }
    ctx.restore();
    return bx;
  }
  /** Tell the layout QA that something important is drawn in this rectangle (in the coordinates the scene's context is drawing with). */
  // a figure laid out by a composition says so (`compose: true`): the camera's safe guard keeps it in the safe zone
  const fig = (S, x, y, w, h, block) => R.qa.add(Object.assign({ kind: 'figure', scene: S.i, x, y, w, h, block: block || null }, S._composing ? { compose: true } : null), S.ctx);
  /** Draw-on arrow from a to b through the style's stroke brush. */
  function arrow(ctx, S, x0, y0, x1, y1, k, o = {}) {
    if (k <= 0) return;
    const w = o.width || 10;
    S.paint.stroke(ctx, [[x0, y0], [x1, y1]], { color: o.color || S.ink, width: w, progress: clamp(k * 1.3), seed: o.seed, as: o.as });
    const a = Math.atan2(y1 - y0, x1 - x0),
      h = (o.head || 26) * clamp((k - 0.7) / 0.3);
    if (h > 0)
      for (const s of [-1, 1])
        S.paint.stroke(ctx, [[x1, y1], [x1 - Math.cos(a + s * 0.55) * h, y1 - Math.sin(a + s * 0.55) * h]], { color: o.color || S.ink, width: w, seed: (o.seed || 0) + 9 + s, as: o.as && 'head' });
  }
  /**
   * The picture of one item: a library object, a big value, a custom draw(ctx, S, box, k), or a plain disc.
   * Returns the box it used.
   */
  function figure(ctx, S, it, cx, cy, size, k, i, block, T0) {
    const box = { x: cx - size / 2, y: cy - size / 2, w: size, h: size };
    if (k <= 0) return box;
    // ambient life (modules/ambient.js): a settled picture breathes and bobs a little, and wobbles once after it lands.
    // The reported box stays the picture's rest box.
    const lf = life.fn && k >= 1 && !(it.value != null && it.big && !it.object && typeof it.draw !== 'function') ? life.fn(S, size, i, T0) : null;
    if (lf) {
      ctx.save();
      ctx.translate(cx, cy + lf.dy);
      if (lf.rot) ctx.rotate(lf.rot);
      ctx.scale(lf.s, lf.s);
      ctx.translate(-cx, -cy);
    }
    if (typeof it.draw === 'function') {
      ctx.save();
      it.draw(ctx, S, box, k);
      ctx.restore();
    } else if (it.object) S.obj(ctx, it.object, cx, cy, size * (it.scale || 1), { k, params: it.params, colors: it.colors, rot: it.rot, flip: it.flip, seed: i });
    else if (it.value != null && it.big) text(ctx, S, it.value, cx, cy, { size: size * 0.5, maxWidth: size * 1.3, maxLines: 1, k, color: color(S, it.color, i), block });
    else S.paint.dot(ctx, cx, cy, size * 0.36 * (k < 1 ? grow(k) : 1), { color: color(S, it.color, i), seed: i });
    if (lf) ctx.restore();
    fig(S, box.x, box.y, box.w, box.h, block);
    return box;
  }
  /** Optional heading; returns the box left for the block itself. */
  function heading(ctx, S, spec, box, T) {
    if (!spec.title) return box;
    text(ctx, S, spec.title, box.x + box.w / 2, box.y + 34, { size: 56, maxWidth: box.w, maxLines: 1, k: pop(S, T - 0.25), box, block: spec.type, accent: color(S, 'accent') });
    return { x: box.x, y: box.y + 96, w: box.w, h: box.h - 96 };
  }

  // ── registry ─────────────────────────────────────────────────────────────
  /**
   * Register a block type.
   *   def.about     one line: what it draws
   *   def.params    { name: 'description' } for the catalog
   *   def.example   a spec literal as a string, for the catalog
   *   def.check     (spec, fail) → call fail('message') for every problem (build-time validation)
   *   def.draw      (ctx, S, spec, box, T, ev) — T is the block's start time in scene-local seconds (−Infinity when the
   *                 block is present from the first frame: time everything from T and that case needs no code);
   *                 ev(d) is when something inside it starts, d seconds into the entrance (see `timing`)
   *   def.lands     (spec, inside, k) → seconds until its main picture has settled — what `land` counts back from
   *                 (default 0.5). `inside`: the block is already there (`enter: 'none'`), only its events are timed
   *                 k: the short-beat factor of the scene (1 at 3.5 s or more) its default delays shrink by
   *   def.items     spec → the list of its staggered items, when it is made of items (`lands` is then ONE item's time)
   *   def.entrance  one line for the catalog: what has landed when `land` says so
   */
  /**
   * Where a scene's blocks draw: the union of their boxes (frame px), or null for a scene without blocks. A style's
   * backdrop keeps its hero-sized pieces (a sun disc, clouds) out of it, so they never sit behind the block's figure.
   * Particles, pins and kinetic type claim no place.
   */
  function keepout(S) {
    if (S._keepout !== undefined) return S._keepout;
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    for (const spec of S.blocks || []) {
      if (!spec || ['particles', 'pin', 'kinetic'].includes(spec.type)) continue;
      const b0 = spec.box ? R.aspect.box(spec.box) : slotBox(S.stage, spec.slot),
        b = spec.compose != null ? area(S, b0) : b0;
      x0 = Math.min(x0, b.x);
      y0 = Math.min(y0, b.y);
      x1 = Math.max(x1, b.x + b.w);
      y1 = Math.max(y1, b.y + b.h);
    }
    return (S._keepout = x1 > x0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null);
  }
  function define(name, def) {
    types[name] = Object.assign({ name }, def);
    return def;
  }
  function render(ctx, S) {
    for (const spec of S.blocks) {
      const def = types[spec.type];
      if (!def) throw new Error(`scene ${S.i + 1}: unknown block type "${spec.type}" (have: ${Object.keys(types).join(', ')})`);
      const box = spec.box ? R.aspect.box(spec.box) : slotBox(S.stage, spec.slot),
        { T, ev } = timing(S, spec);
      R.qa.add({ kind: 'block', scene: S.i, block: spec.type, x: box.x, y: box.y, w: box.w, h: box.h });
      if (S.t < T - 0.3 && !early(S, spec, def)) continue;
      ctx.save();
      if (spec.pulse != null) {
        // pulse: the whole block breathes with the beat, about the centre of its box (Reel.beats.drive)
        const z = R.motion.pulseScale(spec.pulse, S.T),
          cx = box.x + box.w / 2,
          cy = box.y + box.h / 2;
        ctx.translate(cx, cy);
        ctx.scale(z, z);
        ctx.translate(-cx, -cy);
      }
      if (scalers.length) {
        let z = 1;
        for (const f of scalers) z *= f(S, spec);
        if (z !== 1 && isFinite(z) && z > 0) {
          const cx = box.x + box.w / 2,
            cy = box.y + box.h / 2;
          ctx.translate(cx, cy);
          ctx.scale(z, z);
          ctx.translate(-cx, -cy);
        }
      }
      const C = spec.compose != null && COMPOSE[spec.type] && COMPOSE[spec.type][spec.compose],
        inside = heading(ctx, S, spec, box, T);
      if (C) {
        S._composing = true;
        try {
          C.draw(ctx, S, spec, area(S, inside), T, ev);
        } finally {
          S._composing = false;
        }
      }
      else def.draw(ctx, S, spec, inside, T, ev);
      ctx.restore();
    }
  }
  /** Build-time validation of every block in a video: types, required parameters, object names, word anchors, `enter` / `land`. */
  function validate(video) {
    const problems = [],
      show = v => JSON.stringify(v),
      ENTER = ['none', 'pop'];
    (video.scenes || []).forEach((sc, i) => {
      if (!sc || typeof sc !== 'object') return;
      const where = `scene ${i + 1}`;
      /** A string where a time is expected must be readable as one (seconds or a word anchor this scene says). */
      const time = (v, path, key, also = '') => {
        try {
          R.timeOf(i, v);
        } catch (e) {
          problems.push(`${path}.${key}: ${e.message.replace(/^scene \d+: /, '')}${also}`);
        }
      };
      const anchors = (o, path, top) => {
        if (!o || typeof o !== 'object') return;
        if (o.at != null && o.land != null) problems.push(`${path}: \`at\` and \`land\` cannot both be set (at: ${show(o.at)}, land: ${show(o.land)}) — \`at\` is when the entrance starts, \`land\` when it ends: keep one`);
        for (const key of Object.keys(o)) {
          const v = o[key];
          if (key === 'enter' && v != null) {
            // not a time: how the block comes to be there
            if (!top) problems.push(`${path}.enter: \`enter\` belongs to the block, not to one of its parts (got ${show(v)}) — give the part \`at: 0\` to have it there from the first frame`);
            else if (!ENTER.includes(v)) problems.push(`${path}: enter must be 'none' (there from the scene's first frame) or 'pop' (the default entrance), got ${show(v)} — a time goes in \`at\` or \`land\``);
          } else if (/^(at|.+At|land)$/.test(key) && typeof v === 'string') time(v, path, key);
          else if (key === 'land' && v != null && !(typeof v === 'number' && isFinite(v))) problems.push(`${path}.land: must be seconds or a word anchor such as '@word' (got ${show(v)})`);
          else if (key === 'object' && typeof v === 'string' && !R.objects.has(v)) problems.push(`${path}: no object "${v}" in the library (have: ${R.objects.names().join(', ')})`);
          else if (Array.isArray(v)) v.forEach((x, n) => anchors(x, `${path}.${key}[${n}]`));
          else if (v && typeof v === 'object') anchors(v, `${path}.${key}`);
        }
      };
      (sc.blocks || []).forEach((spec, n) => {
        const path = `${where} block ${n + 1} (${spec && spec.type})`,
          def = spec && types[spec.type];
        if (!def) return problems.push(`${where}: unknown block type "${spec && spec.type}" (have: ${Object.keys(types).join(', ')})`);
        if (spec.slot && !['full', 'top', 'bottom', 'left', 'right'].includes(spec.slot)) problems.push(`${path}: slot must be full, top, bottom, left or right`);
        if (spec.pulse != null && R.motion) {
          const e = R.motion.pulseProblem(spec.pulse);
          if (e) problems.push(`${path}.pulse: ${e}`);
        }
        if (def.check) def.check(spec, m => problems.push(`${path}: ${m}`));
        if (spec.compose != null) {
          const table = COMPOSE[spec.type] || {},
            names = Object.keys(table);
          if (!table[spec.compose]) problems.push(`${path}.compose: ${names.length ? `must be one of ${names.map(x => `'${x}'`).join(' ')} (got ${show(spec.compose)})` : `the ${spec.type} block has no other composition (got ${show(spec.compose)}) — blocks with compositions: ${Object.keys(COMPOSE).join(', ')}`}`);
          else {
            if (spec.box || (spec.slot && spec.slot !== 'full')) problems.push(`${path}.compose: a composition lays the block out across the whole stage — not with ${spec.box ? '`box`' : `slot: '${spec.slot}'`} (take one or the other)`);
            if (table[spec.compose].check) table[spec.compose].check(spec, m => problems.push(`${path}: ${m}`));
          }
        }
        anchors(spec, path, true);
      });
      // `intro` is about the video's opening wipe from blank: only scene 1 has one. Elsewhere it would be ignored, silently.
      if (i > 0 && sc.transition && typeof sc.transition === 'object' && sc.transition.intro === false)
        problems.push(`${where} transition: intro: false only switches off the opening wipe of scene 1 — the cut into ${where} is not an intro; for no cut at all write transition: { type: 'cut' }`);
      // The title and the actor can be there on the first frame too: `title: { text, at: 0 }` (or enter: 'none'), `actor: { enter: 0 }` (or 'none').
      // A title's timing may sit in the scene's own `title: { … }` (text or placement) or in the video's `titles: […]`.
      for (const ti of new Set([(video.titles || [])[i], sc.title])) {
        if (!ti || typeof ti !== 'object') continue;
        if (typeof ti.at === 'string') time(ti.at, `${where} title`, 'at');
        if (ti.enter != null && !ENTER.includes(ti.enter)) problems.push(`${where} title: enter must be 'none' (there from the scene's first frame) or 'pop', got ${show(ti.enter)} — a time goes in \`at\``);
      }
      if (sc.actor) {
        // the actor's `enter` is a time (it always was); 'none' and 'pop' are the two it can be called by name
        if (typeof sc.actor.enter === 'string' && !ENTER.includes(sc.actor.enter)) time(sc.actor.enter, `${where} actor`, 'enter', ", or 'none' (standing in place from the scene's first frame) / 'pop' (the default entrance)");
        if (Array.isArray(sc.actor.pose))
          sc.actor.pose.forEach(([t]) => {
            try {
              R.timeOf(i, t);
            } catch (e) {
              problems.push(`${where} actor.pose: ${e.message.replace(/^scene \d+: /, '')}`);
            }
          });
        if (sc.actor.rot != null && !Number.isFinite(sc.actor.rot)) problems.push(`${where} actor.rot: must be a number of radians, e.g. rot: -0.2 for a lean to the left (got ${JSON.stringify(sc.actor.rot)})`);
      }
    });
    // Not here: the times of `sfx`, and every time under a key this walker does not know (a new block parameter, a
    // scene key, the video level, anchors in draw() code). Reel.anchors.audit resolves all of them, for the whole video.
    return problems;
  }
  const need = (spec, fail, key, min, max) => {
    const v = spec[key];
    if (!Array.isArray(v) || v.length < min || v.length > max) fail(`\`${key}\` must list ${min === max ? min : min + '–' + max} items (got ${Array.isArray(v) ? v.length : typeof v})`);
    return Array.isArray(v) ? v : [];
  };

  // ── figure ───────────────────────────────────────────────────────────────
  define('figure', {
    about: 'One hero object in the middle of the stage, with an optional label, note and badge (for example a "?").',
    params: {
      object: 'name of a library object (or `draw(ctx, S, box, k)` for a custom picture)',
      label: 'text under the object',
      note: 'smaller second line',
      badge: 'short text in a chip at the object\'s upper right ("?", "!", "×40")',
      badgeAt: "when the badge pops (default: 0.8 s after the block; with `enter: 'none'`, on the block's `at`)",
      size: 'edge of the object in px (default: as large as the stage allows, at most 560 — two thirds of the stage’s width)',
      params: 'parameters of a parametric object', colors: 'slot overrides, e.g. { a: 2 }', color: 'colour of the plain disc when no object is given',
    },
    example: "{ type: 'figure', object: 'sun', label: 'white light', badge: '?', at: '@sunlight' }",
    entrance: '0.85 s — the object and its label have settled (0.7 s without a label); the note and the badge follow',
    lands: (spec, inside) => (inside ? 0.5 : spec.label ? 0.85 : 0.7), // inside: the badge's pop
    check(spec, fail) {
      if (!spec.object && typeof spec.draw !== 'function') fail('needs `object` (a library object) or `draw`');
    },
    draw(ctx, S, spec, box, T, ev = d => T + d) {
      const textH = (spec.label ? 100 : 0) + (spec.note ? 70 : 0),
        size = Math.min(spec.size || 560, box.w * 0.8, box.h - textH - 20),
        cx = box.x + box.w / 2,
        cy = box.y + (box.h - textH) / 2;
      figure(ctx, S, spec, cx, cy, size, pop(S, T, 0.7), 0, 'figure', T + 0.7);
      let y = cy + size / 2 + 58;
      if (spec.label) {
        text(ctx, S, spec.label, cx, y, { size: 74, maxWidth: box.w, maxLines: 1, k: pop(S, T + 0.35), box, block: 'figure', accent: color(S, 'accent') });
        y += 80;
      }
      if (spec.note) text(ctx, S, spec.note, cx, y, { size: 50, font: 'body', maxWidth: box.w, k: pop(S, T + 0.6), box, block: 'figure' });
      if (spec.badge != null) text(ctx, S, spec.badge, cx + size * 0.4, Math.max(box.y + Math.max(56, size * 0.22) * 0.8, cy - size * 0.36), { size: Math.max(56, size * 0.22), maxWidth: size, maxLines: 1, plate: true, k: pop(S, spec.badgeAt != null ? startOf(S, spec.badgeAt) : ev(0.8)), box, block: 'figure' });
    },
  });

  // ── comparison ───────────────────────────────────────────────────────────
  define('comparison', {
    about: 'Side-by-side A vs B: two columns, each with a picture, a label, an optional value and note, and a divider between them.',
    params: {
      left: '{ label, object | value+big | draw, value, note, color, at, params, colors } — the left side',
      right: 'the same, for the right side',
      vs: 'text of the chip on the divider (default "vs"; "" hides it)',
      highlight: "'left' | 'right' — underline the winner",
      highlightAt: 'when the underline is drawn (default: 1.2 s after the second side)',
    },
    example: "{ type: 'comparison', left: { object: 'wave', params: { cycles: 2.5 }, label: 'red', note: 'long waves' }, right: { object: 'wave', params: { cycles: 7 }, label: 'blue', note: 'short waves', at: '@blue' }, highlight: 'right' }",
    entrance: '0.8 s per side — its picture, value and label have settled; the second side follows by the stagger, and `land` waits for it',
    items: spec => [spec.left, spec.right],
    lands: () => 0.8,
    check(spec, fail) {
      for (const side of ['left', 'right']) if (!spec[side] || spec[side].label == null) fail(`\`${side}\` needs at least a label`);
    },
    draw(ctx, S, spec, box, T, ev = d => T + d) {
      const sides = [spec.left, spec.right],
        times = itemTimes(S, spec, sides, ev(0)),
        gap = 40,
        cw = (box.w - gap) / 2,
        anyValue = sides.some(s => s.value != null && !s.big),
        anyNote = sides.some(s => s.note),
        textH = 100 + (anyValue ? 96 : 0) + (anyNote ? 120 : 0),
        size = Math.min(cw * 0.92, box.h - textH - 10),
        top = box.y + Math.max(0, (box.h - textH - size) / 2);
      sides.forEach((s, i) => {
        const cx = box.x + cw / 2 + i * (cw + gap),
          col = { x: box.x + i * (cw + gap), y: box.y, w: cw, h: box.h },
          t0 = times[i];
        figure(ctx, S, s, cx, top + size / 2, size, pop(S, t0, 0.6), i, 'comparison', t0 + 0.6);
        let y = top + size + 54;
        if (s.value != null && !s.big) {
          text(ctx, S, s.value, cx, y + 4, { size: 84, maxWidth: cw, maxLines: 1, k: pop(S, t0 + 0.2), color: S.ink, box: col, block: 'comparison' });
          y += 96;
        }
        const lb = text(ctx, S, s.label, cx, y, { size: 66, maxWidth: cw, maxLines: 1, k: pop(S, t0 + 0.3), box: col, block: 'comparison' });
        if (spec.highlight === (i ? 'right' : 'left')) {
          const th = spec.highlightAt != null ? startOf(S, spec.highlightAt) : Math.max(...times) + 1.2 * inner(S);
          S.paint.stroke(ctx, [[lb.x - 6, lb.y + lb.h + 8], [lb.x + lb.w + 6, lb.y + lb.h + 8]], { color: color(S, 'accent'), width: 10, progress: pop(S, th, 0.45), seed: 31 });
        }
        if (s.note) text(ctx, S, s.note, cx, y + 88, { size: 48, font: 'body', maxWidth: cw, maxLines: 2, k: pop(S, t0 + 0.5), box: col, block: 'comparison' });
      });
      const mx = box.x + box.w / 2,
        kd = pop(S, T - 0.2, 0.6);
      S.paint.stroke(ctx, [[mx, top], [mx, top + size]], { color: S.ink, width: 5, alpha: 0.35, progress: kd, seed: 5 });
      if (spec.vs !== '') text(ctx, S, spec.vs || 'vs', mx, top + size / 2, { size: 46, maxLines: 1, plate: true, k: pop(S, times[1] - 0.1), block: 'comparison' });
    },
  });

  // ── cutaway ──────────────────────────────────────────────────────────────
  define('cutaway', {
    about: 'A cross-section: stacked layers (or concentric rings) revealed one by one, each with a leader line and a label beside it.',
    params: {
      layers: '2–6 of { label, note, color, size (relative thickness, default 1), object (an icon drawn inside a band), at } — top to bottom, or outside to inside for rings',
      shape: "'bands' (default: a block cut through its layers) | 'rings' (a ball cut through its centre)",
      side: "'right' (default) | 'left' — where the labels go",
    },
    example: "{ type: 'cutaway', layers: [{ label: 'ice', note: '0 °C', color: 'white' }, { label: 'cold water', color: 5, object: 'fish' }, { label: '4 °C water', color: 4, size: 1.4 }] }",
    check(spec, fail) {
      need(spec, fail, 'layers', 2, 6).forEach((l, i) => l && l.label == null && fail(`layers[${i}] needs a label`));
      if (spec.shape && !['bands', 'rings'].includes(spec.shape)) fail("shape must be 'bands' or 'rings'");
    },
    entrance: '0.8 s per layer — its band, leader line and label have settled; `land` waits for the last layer',
    items: spec => spec.layers,
    lands: () => 0.8,
    draw(ctx, S, spec, box, T, ev = d => T + d) {
      const L = spec.layers,
        times = itemTimes(S, spec, L, ev(0)),
        left = spec.side === 'left',
        fw = box.w * 0.46,
        fx = left ? box.x + box.w - fw : box.x,
        lw = box.w - fw - 70,
        lx = left ? box.x + lw : box.x + fw + 70,
        total = L.reduce((s, l) => s + (l.size || 1), 0),
        rings = spec.shape === 'rings';
      fig(S, fx, box.y, fw, box.h, 'cutaway');
      const R0 = Math.min(fw, box.h) / 2,
        ccx = fx + fw / 2,
        ccy = box.y + box.h / 2;
      let acc = 0;
      L.forEach((l, i) => {
        const k = pop(S, times[i], 0.55),
          a0 = acc / total,
          a1 = (acc + (l.size || 1)) / total;
        acc += l.size || 1;
        const rowY = box.y + ((i + 0.5) / L.length) * box.h;
        let ax, ay; // where the leader touches the layer
        if (rings) {
          const r = R0 * (1 - a0);
          if (k > 0) S.paint.dot(ctx, ccx, ccy, r * (k < 1 ? grow(k) : 1), { color: color(S, l.color, i), seed: i });
          const rm = R0 * (1 - (a0 + a1) / 2) * (i === L.length - 1 ? 0.3 : 1),
            ang = lerp(-0.9, 0.9, L.length > 1 ? i / (L.length - 1) : 0.5);
          ax = ccx + (left ? -1 : 1) * Math.cos(ang) * rm;
          ay = ccy + Math.sin(ang) * rm;
        } else {
          const y0 = box.y + a0 * box.h,
            h = (a1 - a0) * box.h;
          S.paint.fill(ctx, pts.rect(fx, y0, fw, h + 1), { color: color(S, l.color, i), grow: k, seed: i, shadow: false });
          if (l.object) S.obj(ctx, l.object, fx + fw * (l.x == null ? 0.5 : l.x), y0 + h / 2, Math.min(h * 0.8, fw * 0.5), { k: pop(S, times[i] + 0.35), params: l.params, colors: l.colors, seed: i });
          ax = left ? fx : fx + fw;
          ay = y0 + h / 2;
        }
        const kx = pop(S, times[i] + 0.2, 0.4),
          ex = left ? lx - 14 : lx - 14;
        S.paint.stroke(ctx, left ? [[ax, ay], [lx + 14, rowY]] : [[ax, ay], [ex, rowY]], { color: S.ink, width: 5, progress: kx, seed: 20 + i });
        const tx = left ? lx : lx,
          col = { x: left ? box.x : lx, y: box.y, w: lw, h: box.h };
        text(ctx, S, l.label, tx, rowY - (l.note ? 26 : 0), { size: 54, align: left ? 'right' : 'left', maxWidth: lw, maxLines: l.note ? 1 : 2, k: pop(S, times[i] + 0.3), box: col, block: 'cutaway' });
        if (l.note) text(ctx, S, l.note, tx, rowY + 36, { size: 46, font: 'body', align: left ? 'right' : 'left', maxWidth: lw, maxLines: 1, k: pop(S, times[i] + 0.45), box: col, block: 'cutaway' });
      });
    },
  });

  // ── flow ─────────────────────────────────────────────────────────────────
  define('flow', {
    about: 'Numbered steps joined by arrows — top to bottom (default) or left to right for up to three short steps.',
    params: {
      steps: '2–5 of { label, object (an icon instead of the numbered disc), color, at, params, colors }',
      direction: "'down' (default) | 'right' (max 3 steps, labels under the nodes)",
      numbered: 'false hides the numbers',
    },
    example: "{ type: 'flow', steps: [{ label: 'Sunlight enters the air' }, { label: 'Blue scatters sideways', at: '@blue' }, { label: 'Red keeps going', at: '@red' }] }",
    check(spec, fail) {
      const st = need(spec, fail, 'steps', 2, spec.direction === 'right' ? 3 : 5);
      st.forEach((s, i) => s && s.label == null && fail(`steps[${i}] needs a label`));
      if (spec.direction && !['down', 'right'].includes(spec.direction)) fail("direction must be 'down' or 'right'");
    },
    entrance: '0.75 s per step — its node, number and label have settled; `land` waits for the last step',
    items: spec => spec.steps,
    lands: () => 0.75,
    draw(ctx, S, spec, box, T, ev = d => T + d) {
      const st = spec.steps,
        n = st.length,
        times = itemTimes(S, spec, st, ev(0)),
        across = spec.direction === 'right';
      const node = across ? Math.max(Math.min(260, (box.w / n) * 0.78, box.h - 190), Math.min(72, (box.w / n) * 0.78)) : Math.min(190, (box.h / n) * 0.7), // a short box keeps a node its number can be read on
        cell = across ? box.w / n : box.h / n;
      // a column of steps is centred in its box: the nodes and the widest label together (short labels no longer leave
      // the right half of the stage empty)
      let dx = 0;
      if (!across) {
        const room = box.w - node - 44 - 6,
          wide = Math.max(...st.map(s => Math.min(room, R.type.layout(ctx, String(s.label), { font: 'display', weight: 700, size: 60, maxWidth: room, maxLines: 2, minSize: 40, lineHeight: 1.14, align: 'left' }).width)));
        dx = Math.max(0, (box.w - (node + 44 + 6 + wide)) / 2);
        dx = dx < 60 ? 0 : Math.round(dx / 4) * 4; // a column that already spans the box stays where it always stood; whole 4-px steps keep the glyphs on the pixel grid at any proxy scale
      }
      st.forEach((s, i) => {
        const k = pop(S, times[i], 0.5),
          cx = across ? box.x + cell * (i + 0.5) : box.x + dx + node / 2 + 6,
          cy = across ? box.y + Math.max(node / 2 + 10, (box.h - 150) / 2) : box.y + cell * (i + 0.5);
        if (i > 0) {
          const ka = pop(S, times[i] - 0.35, 0.4),
            g = node / 2 + 14;
          if (across) arrow(ctx, S, cx - cell + g, cy, cx - g, cy, ka, { seed: i, as: 'path' });
          else arrow(ctx, S, cx, cy - cell + g, cx, cy - g, ka, { seed: i, as: 'path' });
        }
        if (s.object || typeof s.draw === 'function') figure(ctx, S, s, cx, cy, node, k, i, 'flow');
        else {
          S.paint.dot(ctx, cx, cy, (node / 2) * (k < 1 ? grow(k) : 1), { color: color(S, s.color, i), seed: i, as: 'node' });
          fig(S, cx - node / 2, cy - node / 2, node, node, 'flow');
        }
        if (spec.numbered !== false) {
          const big = !(s.object || s.draw);
          text(ctx, S, String(i + 1), big ? cx : cx - node * 0.42, big ? cy : cy - node * 0.42, { size: big ? node * 0.42 : 44, maxLines: 1, plate: true, k: pop(S, times[i] + 0.1), block: 'flow' });
        }
        if (across) text(ctx, S, s.label, cx, cy + node / 2 + 74, { size: 48, maxWidth: cell - 24, maxLines: 3, k: pop(S, times[i] + 0.25), box: { x: cx - cell / 2, y: box.y, w: cell, h: box.h }, block: 'flow', accent: color(S, 'accent') });
        else {
          const tx = box.x + dx + node + 44;
          text(ctx, S, s.label, tx, cy, { size: 60, align: 'left', maxWidth: box.x + box.w - tx, maxLines: 2, k: pop(S, times[i] + 0.25), box, block: 'flow', accent: color(S, 'accent') });
        }
      });
    },
  });

  // ── counter ──────────────────────────────────────────────────────────────
  define('counter', {
    about: 'A big number that counts up or down to its value, with a unit and a label under it and an optional icon above.',
    params: {
      to: 'the final value (required)',
      from: 'the starting value (default 0)',
      dur: 'seconds the count takes (default 1.6)',
      decimals: 'digits after the point (default 0)',
      prefix: 'text glued before the number ("$", "×")', suffix: 'text glued after it ("%", "×", "°C")',
      unit: 'a word or two under the number ("million km")',
      label: 'what the number means, under the unit',
      object: 'a library object above the number', color: 'colour of the number (default: the readable ink)',
    },
    example: "{ type: 'counter', to: 38, suffix: '×', unit: 'more air', label: 'at sunset than at noon', object: 'sun', at: '@thirty' }",
    check(spec, fail) {
      if (!isFinite(+spec.to)) fail('`to` must be a number');
      if (spec.from != null && !isFinite(+spec.from)) fail('`from` must be a number');
    },
    entrance: "`dur` (1.6 s) — the number has reached its value. With `enter: 'none'` the number waits at `from` and counts on `at`; present without an `at`, it shows its value",
    lands: (spec, inside, k = 1) => spec.dur || 1.6 * k,
    draw(ctx, S, spec, box, T, ev = d => T + d) {
      const d = spec.decimals || 0,
        str = v => (spec.prefix || '') + fmt(v, d) + (spec.suffix || ''),
        k = pop(S, ev(0), spec.dur || 1.6 * inner(S)),
        v = lerp(+spec.from || 0, +spec.to, ease.outCubic(k)),
        cx = box.x + box.w / 2,
        textH = (spec.unit ? 96 : 0) + (spec.label ? 130 : 0),
        // with an icon the stack is shared: the icon is a hero too (38 % of the box, up to 300 px), the number a little
        // smaller (34 %, up to 260 px) — before, a 300 px number over a 240 px icon read as a number with a tiny picture
        numH = spec.object ? Math.min(260, box.h * 0.34) : Math.min(300, box.h * 0.4),
        iconH = spec.object ? Math.min(300, box.h * 0.38) : 0,
        top = box.y + Math.max(0, (box.h - iconH - numH - textH) / 2);
      if (spec.object) figure(ctx, S, spec, cx, top + iconH / 2, iconH * 0.92, pop(S, T - 0.3, 0.6), 0, 'counter', T + 0.3);
      // Size from the final value so the number does not change size while it counts.
      const fin = R.type.layout(ctx, str(+spec.to), { font: 'display', weight: 700, size: numH * 0.8, maxWidth: box.w, maxLines: 1, minSize: 60 }),
        ny = top + iconH + numH / 2;
      text(ctx, S, k >= 1 ? str(+spec.to) : str(v), cx, ny, { size: fin.size, minSize: fin.size * 0.8, maxWidth: box.w * 1.25, maxLines: 1, k: pop(S, T - 0.1, 0.4), color: spec.color != null ? color(S, spec.color) : S.ink, box, block: 'counter' });
      // with an icon the unit and the label keep the place they had before the icon grew: the 23 px the shared stack
      // gained come out of the gap under the number (whose glyphs leave room in their band), so a label at the stage's
      // foot does not slide onto a darker ground (papercut's vivid hills)
      let y = ny + numH / 2 + (spec.object ? 32 : 44);
      if (spec.unit) {
        text(ctx, S, spec.unit, cx, y, { size: 76, maxWidth: box.w, maxLines: 1, k: pop(S, T + 0.3), box, block: 'counter', accent: color(S, 'accent') });
        y += 96;
      }
      if (spec.label) text(ctx, S, spec.label, cx, y + 18, { size: 50, font: 'body', maxWidth: box.w * 0.92, maxLines: 2, k: pop(S, T + 0.6), box, block: 'counter' });
    },
  });

  // ── timeline ─────────────────────────────────────────────────────────────
  define('timeline', {
    about: 'Events along a line that draws itself: a date or time on one side, what happened on the other.',
    params: {
      events: '2–5 of { when (short: "1969", "noon"), label, object (an icon instead of the dot), color, at }',
      direction: "'down' (default) | 'right' (max 4 events, `when` above the line, label below)",
    },
    example: "{ type: 'timeline', events: [{ when: 'sunrise', label: 'red sky' }, { when: 'noon', label: 'blue sky', at: '@noon' }, { when: 'sunset', label: 'red again', at: '@sunset' }] }",
    check(spec, fail) {
      need(spec, fail, 'events', 2, spec.direction === 'right' ? 4 : 5).forEach((e, i) => e && e.label == null && e.when == null && fail(`events[${i}] needs \`when\` or \`label\``));
      if (spec.direction && !['down', 'right'].includes(spec.direction)) fail("direction must be 'down' or 'right'");
    },
    entrance: '0.75 s per event — its dot, `when` and label have settled; `land` waits for the last event. A block that is present has its whole line drawn',
    items: spec => spec.events,
    lands: () => 0.75,
    draw(ctx, S, spec, box, T, at = d => T + d) {
      const ev = spec.events,
        n = ev.length,
        times = itemTimes(S, spec, ev, at(0)),
        across = spec.direction === 'right',
        cell = (across ? box.w : box.h) / n,
        lineX = box.x + box.w * 0.34,
        lineY = box.y + box.h * 0.45,
        P = i => (across ? [box.x + cell * (i + 0.5), lineY] : [lineX, box.y + cell * (i + 0.5)]),
        a = across ? [box.x + 6, lineY] : [lineX, box.y + 6],
        b = across ? [box.x + box.w - 6, lineY] : [lineX, box.y + box.h - 6];
      // the line reaches each event just as that event appears
      let reach = 0;
      const span = across ? box.w - 12 : box.h - 12;
      ev.forEach((e, i) => {
        const to = (cell * (i + 0.5) + (i === n - 1 ? cell * 0.5 : 0)) / span,
          from = i ? (cell * (i - 0.5)) / span : 0,
          k = pop(S, times[i] - 0.4, 0.5);
        reach = Math.max(reach, lerp(from, Math.min(1, to), k));
      });
      if (T === PRESENT) reach = 1; // the block was always there: so was its line, and later events land on it
      S.paint.stroke(ctx, [a, b], { color: S.ink, width: 8, progress: reach, seed: 3, as: 'road' });
      fig(S, across ? box.x : lineX - 30, across ? lineY - 30 : box.y, across ? box.w : 60, across ? 60 : box.h, 'timeline');
      // across: an icon never pushes its `when` (52 px type, ≈ 1.14 × its size tall) above the box
      const iconMax = across ? Math.min(190, cell * 0.78, ev.some(e => e.when != null) ? 2 * (lineY - box.y - 34 - 30 - 18) : Infinity) : Math.min(150, cell * 0.7);
      ev.forEach((e, i) => {
        const [x, y] = P(i),
          k = pop(S, times[i], 0.45),
          r = 28;
        if (e.object) S.obj(ctx, e.object, x, y, iconMax, { k, params: e.params, colors: e.colors, seed: i });
        else S.paint.dot(ctx, x, y, r * (k < 1 ? grow(k) : 1), { color: color(S, e.color == null ? 'accent' : e.color, i), seed: i, as: 'stop' });
        const off = e.object ? iconMax / 2 + 18 : 54;
        if (across) {
          const col = { x: x - cell / 2, y: box.y, w: cell, h: box.h };
          if (e.when != null) text(ctx, S, e.when, x, y - off - 34, { size: 52, maxWidth: cell - 16, maxLines: 1, k: pop(S, times[i] + 0.1), box: col, block: 'timeline', color: S.ink });
          if (e.label != null) text(ctx, S, e.label, x, y + off + 56, { size: 44, font: 'body', maxWidth: cell - 16, maxLines: 3, k: pop(S, times[i] + 0.25), box: col, block: 'timeline' });
        } else {
          if (e.when != null) text(ctx, S, e.when, x - off, y, { size: 56, align: 'right', maxWidth: x - off - box.x, maxLines: 2, k: pop(S, times[i] + 0.1), box, block: 'timeline' });
          if (e.label != null) text(ctx, S, e.label, x + off, y, { size: 54, font: 'body', align: 'left', maxWidth: box.x + box.w - x - off, maxLines: 2, k: pop(S, times[i] + 0.25), box, block: 'timeline' });
        }
      });
    },
  });

  // ── zoom ─────────────────────────────────────────────────────────────────
  const ARRANGE = {
    single: () => [[0, 0, 1]],
    ring: n => Array.from({ length: n }, (_, i) => [Math.cos((i / n) * TAU - PI / 2) * 0.58, Math.sin((i / n) * TAU - PI / 2) * 0.58, 0.42]),
    hex: n => [[0, 0, 0.4]].concat(Array.from({ length: Math.max(0, n - 1) }, (_, i) => [Math.cos((i / 6) * TAU) * (i < 6 ? 0.56 : 0.82), Math.sin((i / 6) * TAU + (i < 6 ? 0 : 0.5)) * (i < 6 ? 0.56 : 0.82), 0.4])),
    grid: n => {
      const c = Math.ceil(Math.sqrt(n)),
        r = Math.ceil(n / c);
      return Array.from({ length: n }, (_, i) => [((i % c) + 0.5) / c * 1.3 - 0.65, (Math.floor(i / c) + 0.5) / r * 1.3 - 0.65, 1.1 / Math.max(c, r)]);
    },
    scatter: (n, rnd) => {
      const out = [];
      for (let i = 0, tries = 0; out.length < n && tries < 400; tries++) {
        const a = rnd() * TAU,
          d = Math.sqrt(rnd()) * 0.7,
          p = [Math.cos(a) * d, Math.sin(a) * d, 0.3];
        if (out.every(q => Math.hypot(q[0] - p[0], q[1] - p[1]) > 0.3)) out.push(p);
        i++;
      }
      return out;
    },
  };
  define('zoom', {
    about: 'Zoom into a detail: a source picture with a marked spot, and a large lens that opens from that spot to show what is inside.',
    params: {
      object: 'the source: a library object (or `draw`)',
      target: '[u, v] — the spot on the source, 0…1 across and down (default [0.5, 0.5])',
      detail: '{ object, count (default 1), arrange: single | ring | hex | grid | scatter, drift: true (the pieces jiggle), params, colors } or { draw(ctx, S, box, k) } — what the lens shows',
      label: 'text under the lens',
      sourceLabel: 'text beside the source',
      zoomAt: "when the lens opens (default: 0.9 s after the block; with `enter: 'none'`, on the block's `at`)",
      lens: "colour of the lens disc (default 'white')",
    },
    example: "{ type: 'zoom', object: 'cloud', target: [0.6, 0.5], detail: { object: 'molecule', count: 7, arrange: 'scatter', drift: true }, label: 'tiny molecules', zoomAt: '@molecules' }",
    check(spec, fail) {
      if (!spec.object && typeof spec.draw !== 'function') fail('needs `object` (the source) or `draw`');
      if (!spec.detail || (!spec.detail.object && typeof spec.detail.draw !== 'function')) fail('needs `detail: { object | draw }`');
      else if (spec.detail.arrange && !ARRANGE[spec.detail.arrange]) fail(`detail.arrange must be one of ${Object.keys(ARRANGE).join(', ')}`);
      if (spec.target && !(Array.isArray(spec.target) && spec.target.length === 2)) fail('target must be [u, v]');
    },
    entrance: '2.0 s — the source is in, the lens is open, its detail and label have settled (0.06 s more for every detail piece after the fifth). With `zoomAt` the lens has its own time and the entrance is the source alone: 0.6 s',
    lands(spec, inside, k = 1) {
      const d = spec.detail || {},
        lens = Math.max(spec.label ? 1.1 : 0.95, typeof d.draw === 'function' ? 0.95 : 0.85 + 0.06 * ((d.count || 1) - 1)); // from the moment the lens opens
      return inside ? lens : spec.zoomAt != null ? (spec.sourceLabel ? 0.8 : 0.6) : 0.9 * k + lens;
    },
    draw(ctx, S, spec, box, T, ev = d => T + d) {
      const Tz = spec.zoomAt != null ? startOf(S, spec.zoomAt) : ev(0.9),
        labelH = spec.label ? 100 : 0,
        src = Math.min(box.w * 0.42, box.h * 0.36),
        r = Math.min(box.w * 0.4, spec.lensSize ? spec.lensSize / 2 : Infinity, (box.h - src * 0.55 - labelH - 30) / 2), // the lens tucks under the source's corner: ≈ 60 % of the stage's width
        mirror = !!spec._mirror, // compose: 'mirror' — the source on the right, the lens opening to the left of it
        sx = box.x + box.w * (mirror ? 0.73 : 0.27),
        sy = box.y + src / 2,
        lx = box.x + box.w * (mirror ? 0.43 : 0.57),
        ly = box.y + src * 0.55 + r,
        tg = spec.target || [0.5, 0.5],
        tx = sx + (tg[0] - 0.5) * src,
        ty = sy + (tg[1] - 0.5) * src,
        kz = pop(S, Tz, 0.7),
        ez = ease.outCubic(kz);
      figure(ctx, S, spec, sx, sy, src, pop(S, T, 0.6), 0, 'zoom');
      if (spec.sourceLabel && mirror) text(ctx, S, spec.sourceLabel, sx - src / 2 - 30, sy - src * 0.22, { size: 50, align: 'right', maxWidth: sx - src / 2 - 30 - box.x, maxLines: 2, k: pop(S, T + 0.3), box, block: 'zoom' });
      else if (spec.sourceLabel) text(ctx, S, spec.sourceLabel, sx + src / 2 + 30, sy, { size: 50, align: 'left', maxWidth: box.x + box.w - (sx + src / 2 + 30), maxLines: 2, k: pop(S, T + 0.3), box, block: 'zoom' });
      // marker on the source, then the two guide lines that open into the lens
      const mr = Math.max(18, src * 0.14);
      S.paint.stroke(ctx, pts.circle(tx, ty, mr, 24).concat([pts.circle(tx, ty, mr, 24)[0]]), { color: color(S, 'accent'), width: 8, progress: pop(S, Tz - 0.5, 0.4), seed: 7 });
      if (kz > 0) {
        const ang = Math.atan2(ly - ty, lx - tx);
        for (const s of [-1, 1]) {
          const a = ang + (s * PI) / 2;
          S.paint.stroke(ctx, [[tx + Math.cos(a) * mr, ty + Math.sin(a) * mr], [lx + Math.cos(a) * r, ly + Math.sin(a) * r]], { color: S.ink, width: 5, alpha: 0.5, progress: ez, seed: 11 + s });
        }
        S.paint.fill(ctx, pts.circle(lx, ly, r, 56), { color: color(S, spec.lens == null ? 'white' : spec.lens), grow: kz, seed: 2 });
        fig(S, lx - r, ly - r, 2 * r, 2 * r, 'zoom');
        const d = spec.detail,
          kd = pop(S, Tz + 0.35, 0.6);
        if (typeof d.draw === 'function') {
          if (kd > 0) {
            ctx.save();
            d.draw(ctx, S, { x: lx - r * 0.7, y: ly - r * 0.7, w: r * 1.4, h: r * 1.4 }, kd);
            ctx.restore();
          }
        } else {
          const n = d.count || 1,
            spots = (ARRANGE[d.arrange] || (n > 1 ? ARRANGE.ring : ARRANGE.single))(n, S.rng('zoom'));
          spots.forEach(([u, v, sc], i) => {
            const dx = d.drift ? R.noise.wob(S.T * 0.5, i * 7 + 1) * r * 0.05 : 0,
              dy = d.drift ? R.noise.wob(S.T * 0.5, i * 7 + 4) * r * 0.05 : 0;
            S.obj(ctx, d.object, +(lx + u * r + dx).toFixed(1), +(ly + v * r + dy).toFixed(1), r * 1.5 * sc * (d.scale || 1), { k: pop(S, Tz + 0.35 + i * 0.06, 0.5), params: d.params, colors: d.colors, seed: i });
          });
        }
        S.paint.stroke(ctx, pts.circle(lx, ly, r, 56).concat([pts.circle(lx, ly, r, 56)[0]]), { color: S.ink, width: 9, progress: ez, seed: 4 });
      }
      // the label is centred under the lens, which sits right of the stage's middle: it fits the room either side of it
      if (spec.label) text(ctx, S, spec.label, lx, ly + r + 60, { size: 64, maxWidth: 2 * Math.min(lx - box.x, box.x + box.w - lx), maxLines: 1, k: pop(S, Tz + 0.6), box, block: 'zoom', accent: color(S, 'accent') });
    },
  });

  // ── graph ────────────────────────────────────────────────────────────────
  define('graph', {
    about: 'An animated chart: bars that grow one after another, or a line that draws itself through its points.',
    params: {
      kind: "'bar' (default) | 'line'",
      data: '2–8 of { label, value, color, at } — one bar or one point each',
      unit: 'text glued after every value label ("×", "%", " °C")',
      decimals: 'digits after the point in value labels (default: 0, or 1 when a value is not whole)',
      max: 'top of the scale (default: the largest value)', min: 'bottom of the scale (default 0; line charts default to just under the smallest value)',
      highlight: 'index of the bar / point to emphasise in the accent colour',
      values: "line charts: 'all' | 'ends' (default) | 'none' — which points get a value label (the highlight always does)",
      axis: 'a caption under the chart ("temperature →")',
    },
    example: "{ type: 'graph', data: [{ label: 'red', value: 1 }, { label: 'green', value: 3 }, { label: 'blue', value: 4.9, at: '@blue' }], unit: '×', highlight: 2 }",
    check(spec, fail) {
      need(spec, fail, 'data', 2, 8).forEach((d, i) => d && !isFinite(+d.value) && fail(`data[${i}].value must be a number`));
      if (spec.kind && !['bar', 'line'].includes(spec.kind)) fail("kind must be 'bar' or 'line'");
    },
    entrance: '0.85 s per bar — it has grown and its value is in (0.65 s per point of a line chart); `land` waits for the last one',
    items: spec => spec.data,
    lands: spec => (spec.kind === 'line' ? 0.65 : 0.85),
    draw(ctx, S, spec, box, T, ev = d => T + d) {
      const D = spec.data,
        n = D.length,
        times = itemTimes(S, spec, D, ev(0)),
        line = spec.kind === 'line',
        vals = D.map(d => +d.value),
        dec = spec.decimals != null ? spec.decimals : vals.some(v => v % 1) ? 1 : 0,
        vmax = spec.max != null ? +spec.max : Math.max(...vals),
        lo = Math.min(...vals),
        vmin = spec.min != null ? +spec.min : line ? lo - (vmax - lo) * 0.25 : Math.min(0, lo),
        axisH = spec.axis ? 70 : 0,
        labelH = 90,
        topH = line ? 120 : 90,
        px = box.x + 10,
        pw = box.w - 20,
        py = box.y + topH,
        ph = box.h - topH - labelH - axisH,
        base = py + ph,
        cell = pw / n,
        Y = v => base - ((v - vmin) / (vmax - vmin || 1)) * ph,
        X = i => px + cell * (i + 0.5),
        lab = v => fmt(v, dec) + (spec.unit || ''),
        // a value label centred over the first or last bar / point may be wider than its cell: it slides back into the box
        inside = (str, x, y, o) => {
          const b = text(ctx, S, str, x, y, Object.assign({}, o, { k: 0 }));
          return x + Math.max(0, box.x - b.x) - Math.max(0, b.x + b.w - (box.x + box.w));
        };
      S.paint.stroke(ctx, [[px - 6, base], [px + pw + 6, base]], { color: S.ink, width: 7, progress: pop(S, T - 0.25, 0.5), seed: 1 });
      fig(S, px, py, pw, ph, 'graph');
      const colOf = (d, i) => (spec.highlight === i ? color(S, 'accent') : color(S, d.color, spec.highlight != null ? 3 : i));
      if (line) {
        const P = D.map((d, i) => [X(i), Y(vals[i])]);
        let reach = 0;
        D.forEach((d, i) => {
          reach = Math.max(reach, i ? ((i - 1 + pop(S, times[i] - 0.45, 0.5)) / (n - 1)) : 0);
        });
        S.paint.stroke(ctx, P, { color: color(S, spec.color == null ? 0 : spec.color), width: 12, progress: reach, seed: 6 });
        const which = spec.values || 'ends';
        D.forEach((d, i) => {
          const k = pop(S, times[i], 0.4),
            hi = spec.highlight === i;
          S.paint.dot(ctx, P[i][0], P[i][1], (hi ? 24 : 16) * (k < 1 ? grow(k) : 1), { color: hi ? color(S, 'accent') : color(S, d.color == null ? (spec.color == null ? 0 : spec.color) : d.color), seed: i });
          if (hi || which === 'all' || (which === 'ends' && (i === 0 || i === n - 1)))
          {
            const o = { size: hi ? 58 : 46, maxWidth: Math.min(cell * 1.6, box.w), maxLines: 1, plate: hi, box, block: 'graph' };
            text(ctx, S, lab(vals[i]), inside(lab(vals[i]), P[i][0], P[i][1] - 62, o), P[i][1] - 62, Object.assign(o, { k: pop(S, times[i] + 0.15) }));
          }
          if (d.label != null) text(ctx, S, d.label, P[i][0], base + 48, { size: 52, font: 'body', maxWidth: cell - 8, maxLines: 1, wrap: { size: 38, maxLines: 2 }, k: pop(S, times[i] + 0.1), box, block: 'graph' });
        });
      } else {
        const bw = Math.min(150 + 40 * Math.max(0, 4 - n), cell * 0.64); // two or three bars are wider: a pair of 150 px posts left the stage empty
        D.forEach((d, i) => {
          const k = pop(S, times[i], 0.6),
            x = X(i),
            y = Y(vals[i]),
            h = Math.max(6, base - y);
          S.paint.fill(ctx, pts.roundRect(x - bw / 2, base - h, bw, h, Math.min(14, h / 2)), { color: colOf(d, i), grow: k, cx: x, cy: base, seed: i, as: 'bar', bar: [x, base, bw, h] });
          const o = { size: spec.highlight === i ? 62 : 50, maxWidth: Math.min(cell * 1.2, box.w), maxLines: 1, box, block: 'graph' };
          text(ctx, S, lab(vals[i]), inside(lab(vals[i]), x, base - h - 46, o), base - h - 46, Object.assign(o, { k: pop(S, times[i] + 0.35) }));
          if (d.label != null) text(ctx, S, d.label, x, base + 48, { size: 52, font: 'body', maxWidth: cell - 8, maxLines: 1, wrap: { size: 38, maxLines: 2 }, k: pop(S, times[i] + 0.1), box, block: 'graph' });
        });
      }
      if (spec.axis) text(ctx, S, spec.axis, box.x + box.w / 2, base + labelH + 30, { size: 42, font: 'body', maxWidth: box.w, maxLines: 1, k: pop(S, T + 0.2), box, block: 'graph', alpha: 0.8 });
    },
  });

  // ── kinetic ──────────────────────────────────────────────────────────────
  // The narration's words as moving type. The layout, the timing and the drawing live in modules/kinetic.js (R.kinetic),
  // which also turns the scene key `kinetic: 'slam'` into this block and takes the captions away where it is.
  define('kinetic', {
    about: "The scene's narration as moving type, composed like a poster: every word lands in the stage as it is said, each line set to fill the width, small words smaller, emphasised words bigger on a bar of the accent; the lines said stay on the page while the next lands (a full page slides up). The captions step aside (the type is the caption).",
    params: {
      style: "'pop' (default) | 'slam' | 'type' | 'wave' | 'stack' | 'split' — how a word arrives (see the module catalog)",
      emphasis: "['@word', …] — words set bigger and in the accent (or star them in the say: `*float*`; the stars are not spoken)",
      stress: 'true (default): a word the voice stresses (measured in the narration audio) is set heavier and a little larger; false: none',
      beat: "true | 'beat' | 'half' | 'bar' — each word lands on the nearest line of the music's grid (within the word)",
      from: 'only the words said from this time or anchor on',
      to: '…and before this one',
      size: 'the type size in px for every line (default: as large as the stage allows, at most 150, a short line set up to 1.7× to fill the width)',
      color: 'colour of the words (default: the readable ink)',
      accent: 'colour of the bar under an emphasised word and the rule under a stressed one (default: the accent)',
      captions: 'true keeps the caption chip under the type (default: no captions in this scene)',
    },
    example: "{ type: 'kinetic', style: 'slam', emphasis: ['@float'] }",
    check: (spec, fail) => R.kinetic && R.kinetic.check(spec, fail),
    entrance: 'none of its own — it is there from the first frame, and each word lands as it is said (its first sound, less 0.05 s; or the nearest grid line with `beat`); `at`, `land` and `enter` are refused',
    lands: () => 0,
    draw(ctx, S, spec, box) {
      if (!R.kinetic) throw new Error(`scene ${S.i + 1}: the kinetic block needs modules/kinetic.js in the build`);
      R.kinetic.draw(ctx, S, spec, box);
    },
  });

  // A label pinned to a point of the picture (stage 18). The geometry, the projection through a realistic shot's camera
  // and the drawing live in modules/graphics.js (R.graphics).
  define('pin', {
    about: "A plated label with a leader line (or an arrow) to a point of the picture. In a realistic video the point is a 3D anchor of the shot — the head, an eye, a hand, [x, y, z] — projected through the shot's camera on every frame, so the pin moves with the push-in, the orbit and the operator's hands; in a 2D style it is a point of the frame (the 2D camera carries it).",
    params: {
      text: 'the label (required)',
      note: 'a smaller second line under it',
      to: "where it points — realistic: 'head' 'face' 'eye' 'eyes' 'hand' 'left hand' 'chest' 'hips' 'feet' 'subject' 'waveform', `{ subject: n, part, offset: [x, y, z] }` or a point `[x, y, z]` in metres (see \"Pin anchors\"); 2D: `[x, y]` in frame px",
      side: "'auto' (default: read once where the pin lands — toward the wider half of the frame, above when there is room) | 'left' | 'right' | 'above' | 'below' | 'above-left' | 'above-right' | 'below-left' | 'below-right'",
      offset: '`[dx, dy]` px from the point to the label’s centre, instead of `side`',
      arrow: 'true: an arrow head on the point instead of a ring',
      color: 'the ring’s colour (default the accent)',
      size: 'the label’s type size in px (default 52)',
      plate: 'false: no dark chip behind the label (default true: readable over any picture)',
    },
    example: "{ type: 'pin', text: 'vocal folds', note: 'they buzz', to: 'head', at: '@folds' }",
    entrance: '0.85 s — the ring pops on the point, the line draws out of it, the label has settled',
    lands: () => 0.85,
    check: (spec, fail) => (R.graphics ? R.graphics.checkPin(spec, fail) : fail('the pin needs modules/graphics.js in the build')),
    draw(ctx, S, spec, box, T) {
      if (!R.graphics) throw new Error(`scene ${S.i + 1}: the pin block needs modules/graphics.js in the build`);
      R.graphics.drawPin(ctx, S, spec, box, T);
    },
  });

  // ── compositions (`compose:`) ──────────────────────────────────────────────
  // Other ways to lay out a block that fills the stage: the same parts (the hero picture, the number, the labels) in
  // another composition — the hero against one margin with its words beside it, a number that dominates, a diagonal
  // comparison, a staircase of steps. The block's own `draw` is its default; `def.compose[name].draw(ctx, S, spec, A,
  // T, ev)` draws a composition in A: the stage widened to the safe margins beside it (68 px a side at 9:16; inside a framed style's border), so a
  // hero keeps at least the size it has in the default layout. Text never enters the button column (it keeps left of
  // it below its top); a figure may (the layout QA lets a picture stand there, never a word).
  /** The rectangle a composition lays out in: the block's box, widened to the safe zone's margins when it spans the stage. */
  function area(S, box) {
    const Z = R.ZONES || {},
      safe = Z.safe,
      st = S.stage;
    if (!safe || !st || box.w < st.w - 1) return box;
    // a framed style (woodcut's print, blueprint's ruler, halftone's panel): inside its border and 16 px off it
    const sty = S.style,
      cam = (sty && sty.camera) || {},
      row = (sty && R.camera && R.camera.STYLES && R.camera.STYLES[sty.id]) || {},
      border = +(cam.frame != null ? cam.frame : row.frame) || 0,
      lo = Math.max(safe.x, border ? border + 16 : 0),
      hi = Math.min(safe.x + safe.w, border ? S.W - border - 16 : Infinity);
    const gl = Math.max(0, Math.min(68, box.x - lo - 12)),
      gr = Math.max(0, Math.min(68, hi - (box.x + box.w) - 12));
    return { x: box.x - gl, y: box.y, w: box.w + gl + gr, h: box.h };
  }
  /** The right edge a label in A may reach when it ends at y1: left of the button column once it reaches the column's top. */
  function textRight(A, y1) {
    const r = R.ZONES && R.ZONES.right;
    return r && r.w > 0 && y1 > r.y - 8 ? Math.min(A.x + A.w, r.x - 8) : A.x + A.w;
  }
  /**
   * A column of labels set one under another from `top` (align 'left': starting at x; 'right': ending at x) → the y
   * under the last row. rows: [{ str, o (text options; o.k its pop), gap }]. dry: measure only. A left-aligned row
   * that would reach the button column's top is set narrower.
   */
  function column(ctx, S, rows, x, top, align, A, dry) {
    let y = top;
    for (const r of rows) {
      if (r.str == null || r.str === '') continue;
      const width = y1 => (align === 'left' ? textRight(A, y1) - x : x - A.x),
        o = Object.assign({ maxLines: 2 }, r.o, { align, box: A });
      o.maxWidth = width(y + 1);
      let b = text(ctx, S, r.str, x, 0, Object.assign({}, o, { k: 0, box: null }));
      const w2 = width(y + b.h);
      if (w2 < o.maxWidth - 0.5) {
        o.maxWidth = w2;
        b = text(ctx, S, r.str, x, 0, Object.assign({}, o, { k: 0, box: null }));
      }
      if (!dry) r.got = text(ctx, S, r.str, x, y + b.h / 2, o);
      y += b.h + (r.gap == null ? 16 : r.gap);
    }
    return y;
  }
  /** The badge of a figure (`badge`, `badgeAt`) on the hero's upper corner toward `side` ('right' | 'left'). */
  function badgeOf(ctx, S, spec, cx, cy, size, side, A, ev) {
    if (spec.badge == null) return;
    const bs = Math.max(56, size * 0.22);
    text(ctx, S, spec.badge, cx + (side === 'left' ? -1 : 1) * size * 0.4, Math.max(A.y + bs * 0.8, cy - size * 0.36), { size: bs, maxWidth: size, maxLines: 1, plate: true, k: pop(S, spec.badgeAt != null ? startOf(S, spec.badgeAt) : ev(0.8)), box: A, block: 'figure' });
  }
  const COMPOSE = {};
  /** Register the compositions of a block type: { name: { about, check(spec, fail), draw(ctx, S, spec, A, T, ev) } }. */
  function compose(type, table) {
    COMPOSE[type] = Object.assign(COMPOSE[type] || {}, table);
  }
  const figureRows = (S, spec, T) => [
    { str: spec.label, o: { size: 70, maxLines: 3, k: pop(S, T + 0.35), block: 'figure', accent: color(S, 'accent') }, gap: 18 },
    { str: spec.note, o: { size: 48, font: 'body', maxLines: 3, k: pop(S, T + 0.6), block: 'figure' } },
  ];
  function heroSide(side) {
    return {
      about: side === 'left'
        ? 'the hero large against the left margin (≈ 585 px at 9:16, the default’s 560), the label and the note beside it, set from its upper third'
        : 'the hero large against the right margin, the label and the note beside it on the left, set right-aligned down to its foot',
      draw(ctx, S, spec, A, T, ev = d => T + d) {
        const left = side === 'left',
          gap = 40,
          size = Math.min(spec.size || 640, A.h - 20, Math.max(A.w * 0.6, 560)), // never under the default's 560
          cx = left ? A.x + size / 2 : A.x + A.w - size / 2,
          cy = A.y + A.h / 2;
        figure(ctx, S, spec, cx, cy, size, pop(S, T, 0.7), 0, 'figure', T + 0.7);
        const rows = figureRows(S, spec, T);
        if (left) column(ctx, S, rows, A.x + size + gap, cy - size * 0.3, 'left', A);
        else {
          const x = A.x + A.w - size - gap,
            h = column(ctx, S, rows, x, 0, 'right', A, true);
          column(ctx, S, rows, x, cy + size * 0.42 - h, 'right', A);
        }
        badgeOf(ctx, S, spec, cx, cy, size, left ? 'right' : 'left', A, ev);
      },
    };
  }
  compose('figure', {
    'hero-left': heroSide('left'),
    'hero-right': heroSide('right'),
    thirds: {
      about: 'the hero up against the right margin at the top of the stage, the label and the note under it, set from the left margin: the picture and the words on a diagonal',
      draw(ctx, S, spec, A, T, ev = d => T + d) {
        // the default layout's hero: this one is never smaller (the words are set tighter first)
        const base = Math.min(spec.size || 560, S.stage.w * 0.8, A.h - (spec.label ? 100 : 0) - (spec.note ? 70 : 0) - 20),
          // measured where it will sit (low in the stage: a label there keeps left of the button column, so it may wrap)
          measure = rows => {
            const dry = top => column(ctx, S, rows, A.x, top, 'left', A, true) - top;
            return rows.some(r => r.str) ? Math.max(dry(A.y + A.h - 160), dry(A.y + A.h - dry(A.y + A.h - 160) - 8)) : 0;
          };
        let rows = figureRows(S, spec, T),
          textH = measure(rows);
        if (Math.min(spec.size || 580, A.w * 0.62, A.h - textH - 24) < base) {
          // one line each, as the default layout sets them
          rows = figureRows(S, spec, T).map((r, i) => ({ str: r.str, o: Object.assign({}, r.o, { maxLines: 1, size: i ? 50 : 74 }), gap: 10 }));
          textH = measure(rows);
        }
        const size = Math.max(base, Math.min(spec.size || 580, A.w * 0.62, A.h - textH - 24)),
          cx = A.x + A.w - size / 2,
          cy = A.y + size / 2;
        figure(ctx, S, spec, cx, cy, size, pop(S, T, 0.7), 0, 'figure', T + 0.7);
        column(ctx, S, rows, A.x, A.y + A.h - textH + 8, 'left', A);
        badgeOf(ctx, S, spec, cx, cy, size, 'left', A, ev);
      },
    },
  });

  /** A counter's number as text (sized from the final value, so it never changes size while it counts). */
  function counterNumber(ctx, S, spec, T, ev, x, y, numH, maxW, align, A) {
    const d = spec.decimals || 0,
      str = v => (spec.prefix || '') + fmt(v, d) + (spec.suffix || ''),
      k = pop(S, ev(0), spec.dur || 1.6 * inner(S)),
      v = lerp(+spec.from || 0, +spec.to, ease.outCubic(k)),
      fin = R.type.layout(ctx, str(+spec.to), { font: 'display', weight: 700, size: numH * 0.8, maxWidth: maxW, maxLines: 1, minSize: 60 });
    return text(ctx, S, k >= 1 ? str(+spec.to) : str(v), x, y, { size: fin.size, minSize: fin.size * 0.8, maxWidth: maxW * 1.25, maxLines: 1, align, k: pop(S, T - 0.1, 0.4), color: spec.color != null ? color(S, spec.color) : S.ink, box: A, block: 'counter' });
  }
  compose('counter', {
    number: {
      about: 'the number dominates the stage (up to 440 px tall, set from the left margin); a small icon up in the right corner above it, the unit and the label under it',
      draw(ctx, S, spec, A, T, ev = d => T + d) {
        // the unit sits under the number, never in the band beside the icon (a style's sky — woodcut's moon — is up there)
        const icon = spec.object ? Math.min(210, A.h * 0.27) : 0,
          below = (spec.unit ? 100 : 0) + (spec.label ? 90 : 0),
          numH = Math.max(260, Math.min(440, A.h * 0.52, A.h - icon - below - 20)),
          top = A.y + Math.max(0, (A.h - icon - numH - below) / 2);
        if (spec.object) figure(ctx, S, spec, A.x + A.w - icon / 2, top + icon / 2, icon, pop(S, T - 0.3, 0.6), 0, 'counter', T + 0.3);
        const ny = top + icon + numH / 2;
        counterNumber(ctx, S, spec, T, ev, A.x, ny, numH, textRight(A, ny + numH / 2) - A.x, 'left', A);
        column(
          ctx,
          S,
          [
            { str: spec.unit, o: { size: 76, maxLines: 1, k: pop(S, T + 0.3), block: 'counter', accent: color(S, 'accent') }, gap: 8 },
            { str: spec.label, o: { size: 54, font: 'body', k: pop(S, T + 0.6), block: 'counter' } },
          ],
          A.x + 8,
          ny + numH / 2 + 4,
          'left',
          A,
        );
      },
    },
    'hero-left': {
      about: 'the icon as the hero, large against the left margin (up to 520 px); the number, the unit and the label stacked beside it',
      check: (spec, fail) => !spec.object && fail("compose: 'hero-left' needs an `object` (the hero) — without one write compose: 'number'"),
      draw(ctx, S, spec, A, T, ev = d => T + d) {
        const size = Math.min(520, A.h * 0.66, A.w * 0.52),
          cy = A.y + A.h / 2,
          gap = 40,
          x = A.x + size + gap;
        figure(ctx, S, spec, A.x + size / 2, cy, size, pop(S, T - 0.3, 0.6), 0, 'counter', T + 0.3);
        const numH = Math.min(230, A.h * 0.3),
          rows = [
            { str: spec.unit, o: { size: 66, maxLines: 2, k: pop(S, T + 0.3), block: 'counter', accent: color(S, 'accent') }, gap: 14 },
            { str: spec.label, o: { size: 48, font: 'body', maxLines: 3, k: pop(S, T + 0.6), block: 'counter' } },
          ],
          h = numH + 18 + column(ctx, S, rows, x, 0, 'left', A, true),
          top = cy - h / 2;
        counterNumber(ctx, S, spec, T, ev, x, top + numH / 2, numH, textRight(A, top + numH) - x, 'left', A);
        column(ctx, S, rows, x, top + numH + 18, 'left', A);
      },
    },
  });

  compose('comparison', {
    diagonal: {
      about: 'the two sides on a diagonal: the left side’s picture in the upper left with its words beside it, the right side’s in the lower right with its words to its left, a slanted rule and the vs chip between them',
      draw(ctx, S, spec, A, T, ev = d => T + d) {
        const sides = [spec.left, spec.right],
          times = itemTimes(S, spec, sides, ev(0)),
          gap = 30,
          P = Math.min(400, (A.h - gap) / 2, A.w * 0.42),
          cy = A.y + A.h / 2;
        sides.forEach((s, i) => {
          const t0 = times[i],
            px = i ? A.x + A.w - P / 2 : A.x + P / 2,
            py = i ? A.y + A.h - P / 2 : A.y + P / 2,
            x = i ? A.x + A.w - P - 36 : A.x + P + 36,
            align = i ? 'right' : 'left';
          figure(ctx, S, s, px, py, P, pop(S, t0, 0.6), i, 'comparison', t0 + 0.6);
          const rows = [
            { str: s.value != null && !s.big ? s.value : null, o: { size: 84, maxLines: 1, k: pop(S, t0 + 0.2), color: S.ink, block: 'comparison' }, gap: 8 },
            { str: s.label, o: { size: 66, maxLines: 2, k: pop(S, t0 + 0.3), block: 'comparison' }, gap: 22 },
            { str: s.note, o: { size: 48, font: 'body', maxLines: 2, k: pop(S, t0 + 0.5), block: 'comparison' } },
          ];
          const h = column(ctx, S, rows, x, 0, align, A, true);
          column(ctx, S, rows, x, py - h / 2, align, A);
          if (spec.highlight === (i ? 'right' : 'left') && rows[1].got) {
            const lb = rows[1].got,
              th = spec.highlightAt != null ? startOf(S, spec.highlightAt) : Math.max(...times) + 1.2 * inner(S);
            S.paint.stroke(ctx, [[lb.x - 6, lb.y + lb.h + 8], [lb.x + lb.w + 6, lb.y + lb.h + 8]], { color: color(S, 'accent'), width: 10, progress: pop(S, th, 0.45), seed: 31 });
          }
        });
        const kd = pop(S, T - 0.2, 0.6),
          sl = Math.min(40, gap + 10);
        S.paint.stroke(ctx, [[A.x + 40, cy + sl], [A.x + A.w - 40, cy - sl]], { color: S.ink, width: 5, alpha: 0.35, progress: kd, seed: 5 });
        if (spec.vs !== '') text(ctx, S, spec.vs || 'vs', A.x + A.w / 2, cy, { size: 46, maxLines: 1, plate: true, k: pop(S, times[1] - 0.1), block: 'comparison' });
      },
    },
  });

  compose('flow', {
    stairs: {
      about: 'the steps as a staircase down and across the stage: each node a step to the right of the one above it, its label beside it, the arrows running down the diagonal',
      check: (spec, fail) => spec.direction === 'right' && fail("compose: 'stairs' is a column of steps: not with direction: 'right'"),
      draw(ctx, S, spec, A, T, ev = d => T + d) {
        const st = spec.steps,
          n = st.length,
          times = itemTimes(S, spec, st, ev(0)),
          cell = A.h / n,
          node = Math.min(190, cell * 0.72),
          step = n > 1 ? Math.min(150, (A.w * 0.36) / (n - 1)) : 0;
        st.forEach((s, i) => {
          const k = pop(S, times[i], 0.5),
            cx = A.x + node / 2 + 30 + i * step,
            cy = A.y + cell * (i + 0.5);
          if (i > 0) {
            const px = cx - step,
              py = cy - cell,
              a = Math.atan2(cell, step),
              g = node / 2 + 14;
            arrow(ctx, S, px + Math.cos(a) * g, py + Math.sin(a) * g, cx - Math.cos(a) * g, cy - Math.sin(a) * g, pop(S, times[i] - 0.35, 0.4), { seed: i, as: 'path' });
          }
          if (s.object || typeof s.draw === 'function') figure(ctx, S, s, cx, cy, node, k, i, 'flow');
          else {
            S.paint.dot(ctx, cx, cy, (node / 2) * (k < 1 ? grow(k) : 1), { color: color(S, s.color, i), seed: i, as: 'node' });
            fig(S, cx - node / 2, cy - node / 2, node, node, 'flow');
          }
          if (spec.numbered !== false) {
            const big = !(s.object || s.draw);
            text(ctx, S, String(i + 1), big ? cx : cx - node * 0.42, big ? cy : cy - node * 0.42, { size: big ? node * 0.42 : 44, maxLines: 1, plate: true, k: pop(S, times[i] + 0.1), block: 'flow' });
          }
          const tx = cx + node / 2 + 36,
            probe = text(ctx, S, s.label, tx, cy, { size: 60, align: 'left', maxWidth: textRight(A, cy + 60) - tx, maxLines: 2, k: 0 });
          text(ctx, S, s.label, tx, cy, { size: 60, align: 'left', maxWidth: textRight(A, cy + probe.h / 2) - tx, maxLines: 2, k: pop(S, times[i] + 0.25), box: A, block: 'flow', accent: color(S, 'accent') });
        });
      },
    },
  });

  compose('timeline', {
    zigzag: {
      about: 'the line down the middle of the stage, the events alternating either side of it: the first one’s time on the left and what happened on the right, the next the other way round',
      check: (spec, fail) => spec.direction === 'right' && fail("compose: 'zigzag' runs down the stage: not with direction: 'right'"),
      draw(ctx, S, spec, A, T, at = d => T + d) {
        const ev = spec.events,
          n = ev.length,
          times = itemTimes(S, spec, ev, at(0)),
          cell = A.h / n,
          lineX = A.x + A.w / 2;
        let reach = 0;
        const span = A.h - 12;
        ev.forEach((e, i) => {
          const to = (cell * (i + 0.5) + (i === n - 1 ? cell * 0.5 : 0)) / span,
            from = i ? (cell * (i - 0.5)) / span : 0;
          reach = Math.max(reach, lerp(from, Math.min(1, to), pop(S, times[i] - 0.4, 0.5)));
        });
        if (T === PRESENT) reach = 1;
        S.paint.stroke(ctx, [[lineX, A.y + 6], [lineX, A.y + A.h - 6]], { color: S.ink, width: 8, progress: reach, seed: 3, as: 'road' });
        fig(S, lineX - 30, A.y, 60, A.h, 'timeline');
        const iconMax = Math.min(150, cell * 0.7);
        ev.forEach((e, i) => {
          const y = A.y + cell * (i + 0.5),
            k = pop(S, times[i], 0.45),
            flip = i % 2 === 1;
          if (e.object) S.obj(ctx, e.object, lineX, y, iconMax, { k, params: e.params, colors: e.colors, seed: i });
          else S.paint.dot(ctx, lineX, y, 28 * (k < 1 ? grow(k) : 1), { color: color(S, e.color == null ? 'accent' : e.color, i), seed: i, as: 'stop' });
          const off = e.object ? iconMax / 2 + 22 : 56,
            lx = lineX - off,
            rx = lineX + off,
            rw = textRight(A, y + 60) - rx;
          if (e.when != null) text(ctx, S, e.when, flip ? rx : lx, y, { size: 58, align: flip ? 'left' : 'right', maxWidth: flip ? rw : lx - A.x, maxLines: 2, k: pop(S, times[i] + 0.1), box: A, block: 'timeline', color: S.ink });
          if (e.label != null) text(ctx, S, e.label, flip ? lx : rx, y, { size: 52, font: 'body', align: flip ? 'right' : 'left', maxWidth: flip ? lx - A.x : rw, maxLines: 2, k: pop(S, times[i] + 0.25), box: A, block: 'timeline' });
        });
      },
    },
  });

  compose('graph', {
    rows: {
      about: 'bars laid on their side: one row a value, its label over the bar, the bar growing from the left margin across the stage and its value at the bar’s end (2–6 bars)',
      check(spec, fail) {
        if (spec.kind === 'line') fail("compose: 'rows' lays bars on their side: not with kind: 'line'");
        if (Array.isArray(spec.data) && spec.data.length > 6) fail(`compose: 'rows' takes 2–6 bars (got ${spec.data.length})`);
      },
      draw(ctx, S, spec, A, T, ev = d => T + d) {
        const D = spec.data,
          n = D.length,
          times = itemTimes(S, spec, D, ev(0)),
          vals = D.map(d => +d.value),
          dec = spec.decimals != null ? spec.decimals : vals.some(v => v % 1) ? 1 : 0,
          vmax = spec.max != null ? +spec.max : Math.max(...vals),
          vmin = spec.min != null ? +spec.min : Math.min(0, ...vals),
          axisH = spec.axis ? 70 : 0,
          ph = A.h - axisH,
          row = ph / n,
          labH = D.some(d => d.label != null) ? 62 : 0,
          bh = Math.max(28, Math.min(130, row - labH - 34)),
          x0 = A.x + 14,
          lab = v => fmt(v, dec) + (spec.unit || ''),
          colOf = (d, i) => (spec.highlight === i ? color(S, 'accent') : color(S, d.color, spec.highlight != null ? 3 : i)),
          top = A.y + Math.max(0, (row - labH - bh - 34) / 2);
        S.paint.stroke(ctx, [[x0, A.y - 6], [x0, A.y + ph + 6]], { color: S.ink, width: 7, progress: pop(S, T - 0.25, 0.5), seed: 1 });
        fig(S, x0, A.y, textRight(A, A.y + ph) - x0, ph, 'graph');
        D.forEach((d, i) => {
          const k = pop(S, times[i], 0.6),
            y0 = top + row * i,
            y = y0 + labH + bh / 2,
            hi = spec.highlight === i,
            vs = { size: hi ? 62 : 50, maxLines: 1, align: 'left' },
            vw = text(ctx, S, lab(vmax), 0, 0, Object.assign({}, vs, { size: 62, k: 0, maxWidth: 400 })).w,
            maxLen = textRight(A, y + bh / 2) - x0 - vw - 34,
            len = Math.max(8, ((vals[i] - vmin) / (vmax - vmin || 1)) * maxLen);
          if (d.label != null) text(ctx, S, d.label, x0 + 14, y0 + labH / 2 - 4, { size: 50, font: 'body', align: 'left', maxWidth: textRight(A, y0 + labH) - x0 - 14, maxLines: 1, k: pop(S, times[i] + 0.1), box: A, block: 'graph' });
          S.paint.fill(ctx, pts.roundRect(x0, y - bh / 2, len, bh, Math.min(14, bh / 2)), { color: colOf(d, i), grow: k, cx: x0, cy: y, seed: i, as: 'bar', bar: [x0 + len / 2, y + bh / 2, bh, len] });
          text(ctx, S, lab(vals[i]), x0 + len + 22, y, Object.assign(vs, { maxWidth: vw + 20, k: pop(S, times[i] + 0.35), box: A, block: 'graph' }));
        });
        if (spec.axis) text(ctx, S, spec.axis, x0 + (textRight(A, A.y + A.h) - x0) / 2, A.y + ph + 40, { size: 42, font: 'body', maxWidth: A.w - 40, maxLines: 1, k: pop(S, T + 0.2), box: A, block: 'graph', alpha: 0.8 });
      },
    },
  });

  compose('zoom', {
    mirror: {
      about: 'the zoom the other way round: the source up on the right with its label to its left, the lens opening down to the left of it',
      draw(ctx, S, spec, A, T, ev = d => T + d) {
        const mirrored = Object.assign({}, spec, { _mirror: true });
        types.zoom.draw(ctx, S, mirrored, A, T, ev);
      },
    },
  });

  /** The parameters every block takes, and what goes with them — the head of the catalog (`reely catalog`). */
  const SHARED = {
    at: "when its entrance STARTS: seconds into the scene, or a word anchor like `'@word'` (default 1.0). An `at` of 0 or less (`0`, `'@start'`) means the block is fully there on the scene's first frame — nothing pops, a counter shows its value, a graph its grown bars",
    land: "when its entrance ENDS, instead of `at` (giving both fails the build): the block starts its entrance length earlier — every block below says how long that is — so it has arrived as the word is said. `land: '@word'`",
    enter: "`'pop'` (default) or `'none'`: there from the scene's first frame, whatever `at` says. `at` / `land` then time only what happens inside the block: its staggered items, a badge, the lens, the count",
    stagger: 'seconds between its items when they carry no `at` of their own',
    title: 'a small heading above the block',
    slot: '`full` (default) `top` `bottom` `left` `right` — which part of the stage it takes',
    box: '`{ x, y, w, h }` — an explicit rectangle instead of a slot',
    compose: "another composition of the block across the whole stage and the safe margins beside it (not with `slot` or `box`): figure `'hero-left'` `'hero-right'` `'thirds'` · counter `'number'` `'hero-left'` · comparison `'diagonal'` · flow `'stairs'` · timeline `'zigzag'` · graph `'rows'` · zoom `'mirror'` — the hero at least as large as in the default layout (each block below says what its compositions do)",
    pulse: "`0.06` or `{ amount, sub: 'beat' | 'bar' | 'half' | 'onset', decay, attack }` — the block scales with the music's pulse about the centre of its box (`Reel.beats.drive`); needs a beat grid",
  };
  const NOTES = [
    'Items (steps, events, sides, layers, data points) take `at` or `land` too: each can land on its own word, and one with `at: 0` is there from the first frame.',
    'In a `//@loop on` video nothing enters unless it is told to: a block without `at`, `land` or `enter`, a title without `at` and an actor without `enter` are there from the first frame of their scene. `enter: \'pop\'` brings the entrance back (block, title or actor), and so does a time: `at` / `land` on a block, `at` on a title, `enter: 0.3` on an actor.',
    'Frame 0 of a scene is a picture when everything in it is there: the block (`at: 0` or `enter: \'none\'`), the title (`title: { text: \'…\', at: 0 }`) and the actor (`actor: { enter: 0 }`). The very first frame of the video — the poster frame — is also behind the style\'s opening wipe: `transition: { intro: false }` on scene 1 starts on the composed scene instead (it works with every transition type, and takes the wipe\'s sound with it).',
    "A block made of items lands its untimed items by 55 % of the scene: when the stagger would land the last one later, an item whose label names a word of the say lands on that word (if it is in time), the rest on a tighter stagger (at least 0.2 s apart). `stagger` or `land` on the block keeps the plain arithmetic. An item the file times after 70 % of its scene is a `! pacing:` warning in `reely check` and `reely judge`.",
    'In a short beat — a scene under 3.5 s — every default above shrinks with the scene (× its length / 3.5): the block starts sooner than 1.0 s (as it also does in a scene paced `tight`), and its badge, lens, count and highlight follow sooner. Times you write are kept as written.',
  ];

  R.blocks = {
    define,
    render,
    validate,
    text,
    arrow,
    figure,
    color,
    pop,
    slotBox,
    types,
    timing,
    entrance,
    itemLands,
    LAND_BY,
    LATE_AFTER,
    PRESENT,
    paces,
    scalers,
    life,
    keepout,
    names: () => Object.keys(types),
    catalog: () => Object.values(types).map(t => ({ name: t.name, about: t.about, params: Object.assign({}, t.params || {}, COMPOSE[t.name] ? { compose: Object.entries(COMPOSE[t.name]).map(([k, c]) => `'${k}': ${c.about}`).join(' · ') } : {}), example: t.example || '', entrance: t.entrance || '' })),
    compose,
    compositions: () => Object.fromEntries(Object.entries(COMPOSE).map(([k, v]) => [k, Object.keys(v)])),
    area,
    shared: () => ({ params: Object.assign({}, SHARED), notes: NOTES.slice() }),
  };
})(typeof window !== 'undefined' ? window : globalThis);
