/* modules/tracks.js — parallel layers on the video's shared timeline */
/**
 * TRACKS — a layer that lives on the VIDEO's timeline instead of a scene's: the moon that crosses three scenes, the
 * counter that keeps counting through two cuts, the label that rides the dot. A track is a pure function of global
 * time, so it is the same thing in both pictures of a transition and it never jumps at a cut.
 *
 *   Reel.video({ scenes: [ … ], tracks: [
 *     { id: 'moon', object: 'moon', layer: 'under', depth: 0.4,
 *       keys: { x: [['@start', 860], ['@end', 220, 'ioSine']], y: [['@start', 700], ['4:@falls', 420, 'outCubic']] } },
 *     { id: 'count', from: '2:0', to: '4:@end', block: { type: 'counter', to: 100, dur: 6, unit: 'metres', at: 0.3 } },
 *     { id: 'trail', object: 'star', follow: { track: 'moon', lag: 0.2 }, keys: { y: 90 } },
 *     { id: 'tag', text: 'one path', layer: 'hud', keys: { x: 540, y: 1250 } },
 *   ] })
 *
 * A TRACK
 *   id         a name, unique: follow, Reel.tracks.state(id, T) and the layout QA's messages name the track by it
 *   from, to   global times (Reel.timeAt: 2.5, '2:@word', '3:1.5', '@start', '@end', '@beat#8'); default the whole video
 *   layer      'over' (default) in the world, above the actor, the blocks and draw() · 'under' in the world, right after
 *              the background · 'hud' screen-fixed: above the title, below the texture pass and the captions
 *   depth      world layers under a camera: 1 (default) moves with the content, 0 is at infinity (it neither travels nor
 *              zooms, but rolls and shakes with the camera — layer: 'hud' is the screen-fixed one), 2 is foreground
 *   object | text | draw | block      what it shows — exactly one of:
 *     object   a library name ('sun'); size (px, default 180), colors, color (= colors.a), params. Painted once into a
 *              sprite per ink and moved as a bitmap (sprite: false paints it live; so does keys.k, the style's draw-on,
 *              and a cut that mixes the ink of a track drawn on top: a new colour every frame is no sprite)
 *     text     a label through Reel.blocks.text (fits itself, reports to the QA); size (56), color, textStyle
 *              { font, weight, maxWidth, maxLines, minSize, lineHeight, align, plate, accent }
 *     draw     draw(ctx, K): paints in world (or, on a hud track, frame) coordinates; K below. Return { x, y, w, h } to
 *              mark what it painted for the layout QA (or call K.mark), or give the track a size
 *     block    { type: 'counter', … } with the track's own clock: t = seconds since `from`, dur = to − from. Numbers in
 *              it are seconds since `from`, '@start' / '@end' are the track's, other anchors are global. It lays out in
 *              block.box, or block.slot of the fixed stage (Reel.ZONES.stage); keys.x / y move the centre of that box
 *   keys       { x, y, scale, rot, alpha, k }: a number, or keyframes [[time, value, ease], …] in GLOBAL time (sorted for
 *              you; no ease = 'ioCubic', as everywhere in the engine). x, y and scale may name a layout-QA mark instead of
 *              a number: { at: 'figure' | 'text' | 'title' | 'actor' | words of a label, scene: 3 (from 1), nth: 1,
 *              when: '@word' (scene-local; default the scene's end, its settled picture) } → the mark's centre (scale:
 *              its size over the track's size) — "fly to the sun of scene 3". A world track takes the mark where the
 *              scene's own layout puts it (a camera then moves both alike); a hud or depth-0 track where the frame shows
 *              it at `when`. k is the drawing progress (0…1): objects grow and stroke on in the style's own way, text pops
 *   path       [[x, y] | a mark, …]: a smooth spline (Reel.spline) through the points; along: [[time, 0…1, ease], …] is
 *              how far along it (default `from` → `to`, 'ioSine'); orient: true turns the track to its direction of
 *              travel (keys.rot adds to that). A path places the track: no keys.x / keys.y beside it
 *   cycle      { x: { amp, period | beats, phase }, … } (x y scale rot alpha): amp · sin(2π (t / period + phase)), added
 *              on top; phase in cycles (0…1). In a //@loop on video every period snaps to a whole number of cycles over
 *              the video, so the loop closes. cycle: n (a number) makes K.p run n times over the track's life instead
 *   enter      'pop' (default: scale 0.72 → 1 with a little overshoot, and a fade) · 'fade' · 'scale' · 'none', or
 *              { type, at, dur }: it starts at `from` and takes 0.45 s (under //@motion: the signature's shape and length,
 *              stepped on its twos). In a //@loop on video a track that is there at
 *              0 s enters 'none'
 *   exit       the same, ending at `to` (default 'fade', 0.35 s; 'none' when the track lasts to the video's end)
 *   follow     { track: 'id', lag: 0.12 } or 'id' — follow-through: it trails the leader's position by `lag` seconds,
 *              smoothed (it cuts the corners the leader turns); keys.x / keys.y are then offsets from there
 *   sfx        [{ at: 'enter' | 'exit' | <global time>, fx: 'pop', gain, pitch, pan }]: joins the video's sound effects
 *   pulse      0.06 or { amount, sub, decay, attack }: the scale breathes with the music's pulse (Reel.beats.drive at T)
 *
 * K — what draw(ctx, K) gets (one object per track, reused: read it during the call)
 *   t seconds since `from` · T global seconds · p 0…1 over its life · k the entrance × exit envelope (0…1) · enter ·
 *   exit · x, y, scale, rot, alpha (scale and alpha include the envelope) · draw (keys.k) · id · size · color · W, H ·
 *   S (scene-like: the style, its palette and brushes, S.ink, S.text / S.obj / S.mark, S.t = K.t) · at(spec)
 *   (track-local seconds) · seg(a, b, ease) · apply(ctx) (translate, rotate, scale, alpha) · mark(x, y, w, h)
 *
 * HOW IT IS DRAWN — one thing across a cut
 *   under, over  by the under / over hook of EVERY scene render, at that render's global time: through a transition in
 *            both pictures, so a dissolve or a wipe composites the same pixels through its mask. A transition that
 *            MOVES the scenes' pixels would drag an in-scene track along: while one runs, the over tracks are held out
 *            of both pictures and drawn once after the composite (post), under the world transform of the scene that
 *            owns the frame. The masks of the engine and the style kit (cut, wipe, iris, dissolve, brush, tear, blinds, …)
 *            hold nothing; push and slide (engine.js) and match and morph (modules/morph.js) move the pictures and say
 *            so (`moves = true`). Any other transition moves when the cut's spec says `moves: true`, or
 *            when the function a scene file registers says so (Reel.transitions.<name>.moves = true); Reel.tracks.MOVES
 *            lists the transitions of the running build and whether each moves. Under tracks stay in their pictures
 *            (they are behind them).
 *   hud      once per frame in the post hook, screen-fixed.
 *   Colour   a world track drawn inside a scene takes that scene's S.ink (the style's readable colour for that
 *            background); a hud track takes the owner's, mixed from the outgoing scene's through a transition.
 *   Camera   world tracks move with the content (a camera's world hook paints the content under its transform);
 *            any depth but 1 rescales that move: zoom^depth and the travel of the frame centre × depth, while a roll
 *            and a shake turn and move every depth alike (they are the camera's own, as on its background). Under
 *            modules/camera.js the layer is placed with Reel.camera.matrix(S, depth) — the camera's own model of a
 *            layer at that distance; under any other world hook the same is read off the content's transform.
 *   QA       every label reports through Reel.blocks.text, an object a 'figure' mark; each item carries track: id,
 *            layer and block: "track 'id'", so `reely check` names the track ("the captions cover the track 'moon'
 *            figure"). What lies on top is read from the order of the reports (the order things are painted): an over
 *            or hud track whose figure covers a label painted before it is an error — "the over track 'moon' covers
 *            the figure label “low tide”" — and an under track, painted beneath the blocks and the title, covers none.
 *
 * API   Reel.tracks.state(id, T) → { x, y, scale, rot, alpha, k, enter, exit, visible, … } (a camera can look at a
 *       track; T seconds or a global spec) · Reel.tracks.list · Reel.tracks.compile(video, env) (pure: what validate
 *       and the unit tests use) · Reel.tracks.hide(id | null, on) (tests: leave a track out of the picture) ·
 *       Reel.tracks.moves(spec) (does that cut move the pictures?) · Reel.tracks.MOVES ({ name: moves? } of every
 *       transition this build has)
 */
(function (root) {
  'use strict';
  const R = root.Reel;
  const { clamp, lerp, ease } = R,
    W = R.W,
    H = R.H,
    TAU = Math.PI * 2;

  const LAYERS = ['over', 'under', 'hud'],
    KINDS = ['object', 'text', 'draw', 'block'],
    PROPS = ['x', 'y', 'scale', 'rot', 'alpha', 'k'],
    MARKED = ['x', 'y', 'scale'], // the properties a QA mark can stand in for
    CYCLED = ['x', 'y', 'scale', 'rot', 'alpha'],
    ENVELOPES = ['pop', 'fade', 'scale', 'none'],
    TRACK_KEYS = ['id', 'from', 'to', 'layer', 'depth', 'object', 'text', 'draw', 'block', 'size', 'color', 'colors', 'params', 'textStyle', 'sprite', 'keys', 'path', 'along', 'orient', 'cycle', 'enter', 'exit', 'follow', 'sfx', 'pulse'],
    TEXT_STYLE = ['size', 'color', 'font', 'weight', 'maxWidth', 'maxLines', 'minSize', 'lineHeight', 'align', 'plate', 'accent'],
    QA_KINDS = ['figure', 'text', 'title', 'actor', 'block', 'caption'],
    ENTER = 0.45, // seconds of the default entrance
    EXIT = 0.35,
    LAG = 0.12,
    OBJECT_SIZE = 180, // px: an object track's square, and a text track's type size
    TEXT_SIZE = 56,
    TAPS = 16, // samples of the leader a follower averages
    MAX_CHAIN = 3; // a follows b follows c: each link multiplies the cost by TAPS

  // ── small helpers ─────────────────────────────────────────────────────────
  const show = v => {
    if (typeof v === 'function') return 'a function';
    if (v === undefined) return 'nothing';
    try {
      const s = JSON.stringify(v);
      return s.length > 70 ? s.slice(0, 67) + '…' : s;
    } catch (e) {
      return String(v);
    }
  };
  const num = v => typeof v === 'number' && isFinite(v);
  const sec = v => (num(v) ? +v.toFixed(3) + '' : String(v));
  const plainObject = v => !!v && typeof v === 'object' && !Array.isArray(v);
  function lev(a, b) {
    const d = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      let prev = d[0];
      d[0] = i;
      for (let j = 1; j <= b.length; j++) {
        const t = d[j];
        d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
        prev = t;
      }
    }
    return d[b.length];
  }
  /** The name in `list` that `word` was probably meant to be, or null. */
  function closest(word, list) {
    const w = String(word).toLowerCase();
    let best = null,
      bd = 99;
    for (const c of list) {
      const d = lev(w, c.toLowerCase());
      if (d < bd) [best, bd] = [c, d];
    }
    return best && bd <= Math.max(1, Math.min(2, Math.floor(w.length / 3))) ? best : null;
  }
  const near = (word, list) => {
    const c = closest(word, list);
    return c ? ` — did you mean '${c}'?` : '';
  };
  /** Exponential follow-through weights: TAPS samples [[delay, weight], …] whose weighted mean delay is exactly `lag`. */
  function taps(lag) {
    if (!(lag > 0)) return [[0, 1]];
    const h = (4 * lag) / (TAPS - 1),
      out = [];
    let sw = 0,
      sd = 0;
    for (let j = 0; j < TAPS; j++) {
      const s = j * h,
        w = Math.exp(-s / lag);
      out.push([s, w]);
      sw += w;
      sd += w * s;
    }
    const stretch = lag / (sd / sw); // the truncated, sampled kernel lags a little less than `lag`: stretch it to exactly lag
    for (const t of out) {
      t[0] *= stretch;
      t[1] /= sw;
    }
    return out;
  }

  // ══════════════════════════ compile: data → tracks ═════════════════════════
  /**
   * Read a video's `tracks` into tracks that can be evaluated. Pure: nothing is drawn and nothing outside is changed.
   *   env = { timeAt, timeOf, DURATION, SCENES, meta }   (validate's env, or the boot env with Reel.timeAt / timeOf)
   * → { tracks, byId, problems, refs, state(id, T, look) }. A track with a problem is left out of `tracks`; every
   * problem is one line: where (tracks[n].key, as the build's anchor audit spells it), the track, what was found and what
   * to write instead.
   */
  function compile(video, env) {
    const list = video ? video.tracks : null,
      out = { tracks: [], byId: new Map(), problems: [], refs: [] };
    out.state = (id, T, look) => stateOf(out, id, T, look);
    if (list == null) return out;
    if (!Array.isArray(list)) {
      out.problems.push(`tracks: a list of tracks — tracks: [{ id: 'moon', object: 'moon', keys: { x: …, y: … } }] — got ${show(list)}`);
      return out;
    }
    const seen = new Map();
    list.forEach((spec, n) => {
      const tr = one(spec, n, env, out, seen);
      if (tr) {
        out.tracks.push(tr);
        out.byId.set(tr.id, tr);
      }
    });
    // follow: the leader's compiled track; a chain is short and never comes back to itself
    for (const tr of out.tracks) {
      if (!tr.follow) continue;
      const where = `tracks[${tr.n}].follow (track '${tr.id}')`,
        L = out.byId.get(tr.follow.id);
      if (!L) {
        const ids = list.map(s => s && s.id).filter(x => typeof x === 'string' && x !== tr.id);
        const known = ids.includes(tr.follow.id);
        out.problems.push(`${where}: ${known ? `the track '${tr.follow.id}' has problems of its own (above)` : `there is no track '${tr.follow.id}'${near(tr.follow.id, ids)}`} — follow names another track's id${ids.length ? ` (${ids.map(x => `'${x}'`).join(', ')})` : ''}`);
        tr.bad = true;
        continue;
      }
      tr.follow.leader = L;
    }
    for (const tr of out.tracks) {
      if (!tr.follow || tr.bad) continue;
      const chain = [tr.id];
      for (let L = tr.follow.leader; L; L = L.follow && L.follow.leader) {
        if (chain.includes(L.id)) {
          out.problems.push(`tracks[${tr.n}].follow (track '${tr.id}'): the tracks follow each other in a circle (${chain.concat(L.id).join(' → ')}) — one of them must move on its own (keys or a path)`);
          tr.bad = true;
          break;
        }
        chain.push(L.id);
      }
      if (!tr.bad && chain.length > MAX_CHAIN)
        out.problems.push(`tracks[${tr.n}].follow (track '${tr.id}'): a chain of ${chain.length} followers (${chain.join(' → ')}) — at most ${MAX_CHAIN}: every link averages ${TAPS} samples of the one before. Follow '${chain[chain.length - 1]}' directly with a longer lag`);
    }
    if (out.tracks.some(t => t.bad)) {
      out.tracks = out.tracks.filter(t => !t.bad);
      out.byId = new Map(out.tracks.map(t => [t.id, t]));
    }
    return out;
  }

  /** One track: its checks and its compiled form (null when anything is wrong with it). */
  function one(spec, n, env, out, seen) {
    const at = `tracks[${n}]`,
      problems = out.problems;
    if (!plainObject(spec)) {
      problems.push(`${at}: a track is an object { id, object | text | draw | block, from, to, keys } — got ${show(spec)}`);
      return null;
    }
    const D = env.DURATION,
      SC = env.SCENES,
      loop = !!(env.meta && env.meta.loop === 'on'),
      id = spec.id,
      who = typeof id === 'string' && id ? ` (track '${id}')` : '';
    let ok = true;
    const bad = (key, msg) => {
      ok = false;
      problems.push(`${at}${key ? '.' + key : ''}${who}: ${msg}`);
    };
    if (typeof id !== 'string' || !/^[A-Za-z][\w-]*$/.test(id))
      bad('id', `${id == null ? 'every track needs an id' : `the id must be a name — got ${show(id)}`}: a letter, then letters, digits, '-' or '_' (id: 'moon') — follow, Reel.tracks.state and the layout QA name the track by it`);
    else if (seen.has(id)) bad('id', `the id '${id}' is taken by tracks[${seen.get(id)}] — every track needs its own`);
    else seen.set(id, n);
    for (const k of Object.keys(spec)) if (!TRACK_KEYS.includes(k)) bad(k, `a track has no key ${show(k)}${near(k, TRACK_KEYS)} (its keys: ${TRACK_KEYS.join(', ')})`);

    /** A global time spec → seconds (NaN after reporting the problem). */
    const time = (v, key) => {
      if (num(v)) return v;
      if (typeof v !== 'string') {
        bad(key, `a time is seconds on the video's timeline, 'N:@word' or 'N:seconds' (scene N, from 1), '@start' or '@end' — got ${show(v)}`);
        return NaN;
      }
      try {
        return env.timeAt(v);
      } catch (e) {
        bad(key, (e && e.message) || String(e));
        return NaN;
      }
    };
    const from = spec.from == null ? 0 : time(spec.from, 'from'),
      to = spec.to == null ? D : time(spec.to, 'to');
    if (from < 0 || from >= D) bad('from', `${show(spec.from)} is ${sec(from)} s, outside the video (0–${sec(D)} s)`);
    if (to > D + 1e-6) bad('to', `${show(spec.to)} is ${sec(to)} s, after the video's end (${sec(D)} s) — write '@end'`);
    if (num(from) && num(to) && from >= 0 && from < D && !(to > from))
      bad('to', `the track ends (${spec.to == null ? 'the end' : show(spec.to)} = ${sec(to)} s) before it starts (${spec.from == null ? 'the start' : show(spec.from)} = ${sec(from)} s) — \`to\` must come after \`from\``);

    // what it shows
    const kinds = KINDS.filter(k => spec[k] != null),
      kind = kinds[0];
    if (kinds.length > 1) bad('', `it shows ${kinds.map(k => '`' + k + '`').join(' and ')} — a track shows exactly one thing: keep one, and give the other a track of its own`);
    else if (!kind) bad('', "it shows nothing — give it one of object: 'sun', text: 'a label', draw(ctx, K) or block: { type: 'counter', … }");
    else if (kind === 'object' && (typeof spec.object !== 'string' || !R.objects.has(spec.object)))
      bad('object', `no object ${show(spec.object)} in the library${typeof spec.object === 'string' ? near(spec.object, R.objects.names()) : ''} (have: ${R.objects.names().join(', ')})`);
    else if (kind === 'text' && ((typeof spec.text !== 'string' && !num(spec.text)) || String(spec.text).trim() === '')) bad('text', `text is the words to show — got ${show(spec.text)}`);
    else if (kind === 'draw' && typeof spec.draw !== 'function') bad('draw', `draw is a function (ctx, K) that paints the track — got ${show(spec.draw)}`);
    else if (kind === 'block') checkBlock(spec.block, bad);

    const layer = spec.layer == null ? 'over' : spec.layer;
    if (!LAYERS.includes(layer)) bad('layer', `${show(layer)} is not a layer — 'over' (in the world, above the blocks: the default), 'under' (in the world, behind the actor and the blocks) or 'hud' (screen-fixed, above the title)`);
    const depth = spec.depth == null ? 1 : spec.depth;
    if (!num(depth) || depth < 0) bad('depth', `depth is a number, 0 or more (1 moves with the world, 0 stays put, 2 is foreground) — got ${show(depth)}`);
    else if (layer === 'hud' && depth !== 1) bad('depth', `a hud track is screen-fixed — no camera moves it, so depth ${depth} would do nothing: use layer: 'over' (or 'under') for parallax, or leave depth out`);

    if (spec.size != null && !(num(spec.size) && spec.size > 0)) bad('size', `size is px, more than 0 — got ${show(spec.size)}`);
    if (spec.size != null && kind === 'block') bad('size', 'a block lays itself out in its box — give the block a box: { x, y, w, h } (or a slot), and scale it with keys.scale');
    if (spec.color != null && typeof spec.color !== 'string') bad('color', `color is a colour ('#ffcc00', or a palette role: 'accent', 'ink', 'white') — got ${show(spec.color)}`);
    if (spec.color != null && kind === 'block') bad('color', 'a block takes its colours from its own keys — block: { color: … }');
    if (spec.colors != null && !plainObject(spec.colors)) bad('colors', `colors overrides an object's colour slots, e.g. { a: 'accent', b: 2 } — got ${show(spec.colors)}`);
    if (spec.params != null && !plainObject(spec.params)) bad('params', `params is an object of the object's parameters, e.g. { cycles: 3 } — got ${show(spec.params)}`);
    if (spec.textStyle != null) {
      if (kind !== 'text') bad('textStyle', 'textStyle styles a text track — this track shows ' + (kind ? `a ${kind}` : 'nothing'));
      else if (!plainObject(spec.textStyle)) bad('textStyle', `textStyle is { ${TEXT_STYLE.join(', ')} } — got ${show(spec.textStyle)}`);
      else for (const k of Object.keys(spec.textStyle)) if (!TEXT_STYLE.includes(k)) bad('textStyle.' + k, `no text style ${show(k)}${near(k, TEXT_STYLE)} (have: ${TEXT_STYLE.join(', ')})`);
    }
    if (spec.sprite != null && (typeof spec.sprite !== 'boolean' || kind !== 'object')) bad('sprite', `sprite: false paints an object track live on every frame instead of moving one bitmap — it takes true or false, on an object track (got ${show(spec.sprite)})`);

    /** An ease: a name in Reel.ease, a function, or nothing ('ioCubic', as the engine's keyframes). */
    const easeOf = (e, key) => {
      if (e == null) return R.E('ioCubic');
      if (typeof e === 'function') return e;
      if (typeof e === 'string' && ease[e]) return ease[e];
      bad(key, `no ease ${show(e)}${typeof e === 'string' ? near(e, Object.keys(ease)) : ''} (have: ${Object.keys(ease).join(', ')})`);
      return null;
    };
    /** A layout-QA mark standing in for a number. */
    const ref = (v, key) => {
      const odd = Object.keys(v).filter(k => !['at', 'scene', 'nth', 'when'].includes(k));
      if (odd.length) {
        bad(key, `a mark is { at: 'figure' | 'text' | 'title' | 'actor' | words of a label, scene: N (from 1), nth: 1, when: '@word' } — it has no ${show(odd[0])}`);
        return undefined;
      }
      if (typeof v.at !== 'string' || !v.at.trim()) bad(key + '.at', `at names the mark: its kind (${QA_KINDS.join(', ')}) or words of its label — got ${show(v.at)}`);
      if (!Number.isInteger(v.scene) || v.scene < 1 || v.scene > SC) bad(key + '.scene', `scene is the scene the mark is in, counted from 1 (this video has 1–${SC}) — got ${show(v.scene)}`);
      if (v.nth != null && !(Number.isInteger(v.nth) && v.nth >= 1)) bad(key + '.nth', `nth counts the matching marks from 1 — got ${show(v.nth)}`);
      let when = null;
      if (v.when != null && Number.isInteger(v.scene) && v.scene >= 1 && v.scene <= SC)
        try {
          when = num(v.when) ? v.when : env.timeOf(v.scene - 1, v.when);
        } catch (e) {
          bad(key + '.when', `in scene ${v.scene}: ${String((e && e.message) || e).replace(/^scene \d+: /, '')}`);
        }
      const what = QA_KINDS.includes(v.at) ? `the ${v.at} mark` : `the label ${show(v.at)}`,
        // a world track is painted under the scene's camera, like the mark: it takes the mark where the scene's own
        // layout has it (Reel.marks raw). A frame-fixed one (hud, depth 0) takes it where the frame shows it.
        frame = layer === 'hud' || depth === 0,
        r = { mark: true, at: String(v.at || ''), i: v.scene - 1, nth: v.nth || 1, when, frame, x: NaN, y: NaN, size: NaN, k: NaN, what: `${what}${(v.nth || 1) > 1 ? ' #' + v.nth : ''} of scene ${v.scene}` };
      out.refs.push(r);
      return r;
    };
    /** A value in a keyframe: a number, or a mark where one may stand in. */
    const value = (v, key, prop) => {
      if (num(v)) {
        if ((prop === 'along' || prop === 'alpha' || prop === 'k') && (v < 0 || v > 1)) bad(key, `${prop === 'along' ? 'along is how far along the path, ' : prop + ' is '}0…1 — got ${v}`);
        return v;
      }
      if (plainObject(v) && 'at' in v && MARKED.includes(prop)) return ref(v, key);
      bad(key, `${prop} takes ${MARKED.includes(prop) ? "a number or a mark { at: 'figure', scene: N }" : 'a number'} — got ${show(v)}`);
      return undefined;
    };
    /** A number, or keyframes [[time, value, ease], …] → { c } or { rows: [[t, v, ease, n]] } (sorted by time). */
    const channel = (v, key, prop) => {
      if (num(v) || (plainObject(v) && 'at' in v)) {
        const c = value(v, key, prop);
        return c === undefined ? null : num(c) ? { c, rows: null } : { c: null, rows: [[0, c, R.E('linear'), 0]] };
      }
      if (!Array.isArray(v) || !v.length) {
        bad(key, `${prop} is a number or keyframes [[time, value, ease], …] — got ${show(v)}`);
        return null;
      }
      const rows = [];
      v.forEach((row, m) => {
        const where = `${key}[${m}]`;
        if (!Array.isArray(row) || row.length < 2 || row.length > 3) return bad(where, `a keyframe is [time, value] or [time, value, ease] — got ${show(row)}`);
        const t = row[0] == null ? (bad(where + '[0]', 'every keyframe starts with its time'), NaN) : time(row[0], where + '[0]'),
          val = value(row[1], where + '[1]', prop),
          e = easeOf(row[2], where + '[2]');
        if (num(t) && val !== undefined && e) rows.push([t, val, e, m]);
      });
      rows.sort((a, b) => a[0] - b[0] || a[3] - b[3]); // stable: two keys at one time are a jump, in the order written
      return rows.length ? { c: null, rows } : null;
    };

    const keys = {};
    if (spec.keys != null && !plainObject(spec.keys)) bad('keys', `keys is { ${PROPS.join(', ')} } — each a number or keyframes [[time, value, ease], …] — got ${show(spec.keys)}`);
    else
      for (const p of Object.keys(spec.keys || {})) {
        if (!PROPS.includes(p)) bad('keys.' + p, `there is no key ${show(p)}${near(p, PROPS)} — keys: ${PROPS.join(', ')}`);
        else if (spec.keys[p] != null) keys[p] = channel(spec.keys[p], 'keys.' + p, p);
      }
    // a frame point written in the 9:16 frame, carried into this aspect's (engine.js's aspect map; the identity at 9:16)
    const AM = R.aspect;
    if (AM && !AM.same && spec.follow == null)
      for (const p of ['x', 'y'])
        if (keys[p]) {
          const f = AM[p];
          if (keys[p].rows === null) keys[p].c = typeof keys[p].c === 'number' ? f(keys[p].c) : keys[p].c;
          else if (keys[p].rows) for (const r of keys[p].rows) if (typeof r[1] === 'number') r[1] = f(r[1]);
        }
    if (keys.k && kind === 'block') bad('keys.k', 'a block times its own entrance (its at / land / enter) — leave keys.k out');

    let path = null;
    if (spec.path != null) {
      if (!Array.isArray(spec.path) || spec.path.length < 2) bad('path', `a path is two or more points [[x, y], …] (or marks { at: 'figure', scene: N }) — got ${show(spec.path)}`);
      else {
        const pts = spec.path.map((p, m) =>
          Array.isArray(p) && p.length === 2 && p.every(num) ? (R.aspect ? R.aspect.point(p.slice()) : p.slice()) : plainObject(p) && 'at' in p ? ref(p, `path[${m}]`) : bad(`path[${m}]`, `a point is [x, y] or a mark { at: 'figure', scene: N } — got ${show(p)}`),
        );
        const along = spec.along == null ? { c: null, rows: [[from, 0, ease.linear, 0], [to, 1, ease.ioSine, 1]] } : channel(spec.along, 'along', 'along');
        path = { pts, along, d: null, L: null, gen: -1, x: 0, y: 0, angle: 0 };
      }
      if (keys.x || keys.y) bad('path', 'a path places the track — leave keys.x and keys.y out (offset it with cycle, or move the points)');
    } else if (spec.along != null) bad('along', 'along moves the track along its path — give it a path: [[x, y], …]');
    if (spec.orient != null && typeof spec.orient !== 'boolean') bad('orient', `orient is true or false — got ${show(spec.orient)}`);
    else if (spec.orient && !path) bad('orient', 'orient: true turns the track to the direction it travels along its path — give it a path: [[x, y], …]');

    let cycle = null,
      cycles = null;
    if (num(spec.cycle)) {
      if (spec.cycle <= 0) bad('cycle', `cycle: n runs K.p n times over the track's life — n must be more than 0 (got ${spec.cycle})`);
      else cycles = spec.cycle;
    } else if (spec.cycle != null) {
      if (!plainObject(spec.cycle)) bad('cycle', `cycle is { x: { amp, period, phase }, … } (or a number: K.p runs that many times) — got ${show(spec.cycle)}`);
      else {
        cycle = [];
        for (const p of Object.keys(spec.cycle)) {
          const c = spec.cycle[p],
            key = 'cycle.' + p;
          if (!CYCLED.includes(p)) {
            bad(key, `there is no cycle ${show(p)}${near(p, CYCLED)} — cycle: ${CYCLED.join(', ')}`);
            continue;
          }
          if (!plainObject(c)) {
            bad(key, `a cycle is { amp, period, phase } (or { amp, beats, phase }) — got ${show(c)}`);
            continue;
          }
          const odd = Object.keys(c).filter(k => !['amp', 'period', 'beats', 'phase'].includes(k));
          if (odd.length) bad(key, `a cycle has no ${show(odd[0])} — it is { amp, period | beats, phase }`);
          if (!num(c.amp)) bad(key + '.amp', `amp is how far it swings (px, or scale / radians / alpha) — got ${show(c.amp)}`);
          if ((c.period == null) === (c.beats == null)) bad(key, `give exactly one of period (seconds) and beats — got ${c.period == null ? 'neither' : 'both'}`);
          else if (c.period != null && !(num(c.period) && c.period > 0)) bad(key + '.period', `period is seconds, more than 0 — got ${show(c.period)}`);
          else if (c.beats != null && !(num(c.beats) && c.beats > 0)) bad(key + '.beats', `beats is how many beats one cycle lasts, more than 0 — got ${show(c.beats)}`);
          else if (c.beats != null && !(R.ext && R.ext('beats')))
            bad(key + '.beats', 'a cycle in beats needs the beat grid (modules/beats.js), which is not in this build — write period: <seconds> instead');
          if (c.phase != null && !num(c.phase)) bad(key + '.phase', `phase is where in its cycle it starts, in cycles (0…1) — got ${show(c.phase)}`);
          let period = c.period || null;
          // a loop closes only if every cycle fits a whole number of times into the video
          if (period && loop) period = D / Math.max(1, Math.round(D / period));
          cycle.push({ p, amp: c.amp, period, beats: c.beats || null, phase: c.phase || 0 });
        }
        if (!cycle.length) cycle = null;
      }
    }

    /** enter / exit → { type, at, dur } */
    const envelope = (v, key, dflt) => {
      const o = v == null ? {} : typeof v === 'string' ? { type: v } : v;
      if (!plainObject(o)) {
        bad(key, `${key} is ${ENVELOPES.map(x => `'${x}'`).join(', ')} or { type, at, dur } — got ${show(v)}`);
        return null;
      }
      const odd = Object.keys(o).filter(k => !['type', 'at', 'dur'].includes(k));
      if (odd.length) bad(key, `${key} has no ${show(odd[0])} — it is { type, at, dur }`);
      const type = o.type == null ? dflt : o.type;
      if (!ENVELOPES.includes(type)) bad(key, `${show(type)} is not an ${key === 'enter' ? 'entrance' : 'exit'} — ${ENVELOPES.map(x => `'${x}'`).join(', ')}${typeof type === 'string' ? near(type, ENVELOPES) : ''}`);
      // the default length: the classic one, or the active motion signature's (modules/motion.js)
      const base = key === 'enter' ? ENTER : EXIT,
        dur = o.dur == null ? (R.motion ? R.motion.duration(key, base) : base) : o.dur;
      if (!(num(dur) && dur >= 0)) bad(key + '.dur', `dur is seconds, 0 or more — got ${show(o.dur)}`);
      return { type, dur, at: o.at == null ? null : time(o.at, key + '.at') };
    };
    const enter = envelope(spec.enter, 'enter', loop && from <= 1e-9 ? 'none' : 'pop'),
      exit = envelope(spec.exit, 'exit', to >= D - 1e-9 ? 'none' : 'fade');
    if (enter && num(from) && num(to)) {
      if (enter.at == null) enter.at = from;
      else if (num(enter.at) && (enter.at < from - 1e-9 || enter.at >= to)) bad('enter.at', `the entrance starts at ${sec(enter.at)} s, outside the track's life (${sec(from)}–${sec(to)} s)`);
    }
    if (exit && num(from) && num(to) && num(exit.dur)) {
      if (exit.at == null) exit.at = to - exit.dur;
      else if (num(exit.at) && (exit.at < from || exit.at + exit.dur > to + 1e-9))
        bad('exit.at', `the exit runs ${sec(exit.at)}–${sec(exit.at + exit.dur)} s, outside the track's life (${sec(from)}–${sec(to)} s) — the exit ENDS by \`to\`: leave exit.at out, or move \`to\``);
    }

    let follow = null;
    if (spec.follow != null) {
      const f = typeof spec.follow === 'string' ? { track: spec.follow } : spec.follow;
      if (!plainObject(f) || typeof f.track !== 'string') bad('follow', `follow is { track: 'id', lag: 0.12 } (or just the leader's id) — got ${show(spec.follow)}`);
      else {
        const odd = Object.keys(f).filter(k => !['track', 'lag'].includes(k)),
          lag = f.lag == null ? LAG : f.lag;
        if (odd.length) bad('follow', `follow has no ${show(odd[0])} — it is { track, lag }`);
        if (!(num(lag) && lag >= 0)) bad('follow.lag', `lag is seconds behind the leader, 0 or more — got ${show(f.lag)}`);
        if (f.track === id) bad('follow', 'a track cannot follow itself — name another track');
        if (spec.path != null) bad('follow', 'a track either follows its leader or runs along its own path — keep one');
        follow = { id: f.track, lag, leader: null, taps: taps(lag), x: 0, y: 0 };
      }
    }

    if (spec.pulse != null) {
      const e = R.motion ? R.motion.pulseProblem(spec.pulse) : 'needs modules/motion.js, which is not in this build';
      if (e) bad('pulse', e);
    }
    const sfx = [];
    if (spec.sfx != null) {
      if (!Array.isArray(spec.sfx)) bad('sfx', `sfx is a list [{ at: 'enter', fx: 'pop' }, …] — got ${show(spec.sfx)}`);
      else
        spec.sfx.forEach((e, m) => {
          const where = `sfx[${m}]`,
            FX = R.audio && R.audio.FX;
          if (!plainObject(e)) return bad(where, `a sound is { at: 'enter' | 'exit' | <time>, fx: 'pop', gain, pitch, pan } — got ${show(e)}`);
          if (typeof e.fx !== 'string' || (FX && !FX[e.fx])) bad(where + '.fx', `no sound effect ${show(e.fx)}${FX && typeof e.fx === 'string' ? near(e.fx, Object.keys(FX)) : ''}${FX ? ` (have: ${Object.keys(FX).join(', ')})` : ''}`);
          for (const k of ['gain', 'pitch', 'pan']) if (e[k] != null && !num(e[k])) bad(`${where}.${k}`, `${k} is a number — got ${show(e[k])}`);
          const when = e.at == null ? 'enter' : e.at;
          sfx.push({ when, t: when === 'enter' || when === 'exit' ? null : time(when, where + '.at'), fx: e.fx, gain: e.gain, pitch: e.pitch, pan: e.pan });
        });
    }
    if (!ok) return null;

    // the block's box is fixed (a scene's own stage would move under it at a cut when an actor comes or goes)
    const box = kind === 'block' ? spec.block.box || R.blocks.slotBox(R.ZONES.stage, spec.block.slot) : null,
      ts = spec.textStyle || {},
      tr = {
        id,
        n,
        kind,
        layer,
        depth,
        from,
        to,
        life: to - from,
        end: to >= D - 1e-9, // lasts to the video's end: its last instant is drawn too
        spec,
        object: spec.object,
        text: kind === 'text' ? String(spec.text) : null,
        draw: kind === 'draw' ? spec.draw : null,
        block: kind === 'block' ? spec.block : null,
        box,
        inner: null,
        size: spec.size != null ? spec.size : kind === 'text' ? ts.size || TEXT_SIZE : kind === 'object' ? OBJECT_SIZE : null,
        color: spec.color || ts.color || null,
        colors: spec.color && kind === 'object' ? Object.assign({ a: spec.color }, spec.colors) : spec.colors || null,
        params: spec.params || null,
        sprite: kind === 'object' && spec.sprite !== false && !keys.k,
        keys,
        path,
        orient: !!spec.orient,
        cycle,
        cycles,
        enter,
        exit,
        follow,
        sfx,
        pulse: spec.pulse == null ? null : spec.pulse, // scales with the music's pulse (Reel.beats.drive)
        cx: box ? box.x + box.w / 2 : W / 2, // where it stands without keys: the frame's centre, a block its box's
        cy: box ? box.y + box.h / 2 : H / 2,
        look: kind === 'object' ? JSON.stringify([spec.object, spec.colors || null, spec.color || null, spec.params || null]) : '',
        K: null,
        P: null,
        at: new Map(),
        scratch: { x: 0, y: 0, rot: 0, scale: 1, alpha: 1, draw: 1 },
        bad: false,
      };
    if (kind === 'text') tr.textOpts = Object.assign({ size: tr.size, maxWidth: 900, maxLines: 2 }, ts, { size: tr.size, color: tr.color || undefined, k: 1, alpha: null });
    return tr;
  }

  /** A block inside a track: a known type, its own checks, library names. Its times are the track's (see the reference). */
  function checkBlock(b, bad) {
    if (!plainObject(b)) return bad('block', `block is a block spec { type: 'counter', … } — got ${show(b)}`);
    const types = R.blocks.types,
      def = types[b.type];
    if (!def) return bad('block.type', `unknown block type ${show(b.type)}${typeof b.type === 'string' ? near(b.type, Object.keys(types)) : ''} (have: ${Object.keys(types).join(', ')})`);
    if (b.slot != null && !['full', 'top', 'bottom', 'left', 'right'].includes(b.slot)) bad('block.slot', `slot must be full, top, bottom, left or right — got ${show(b.slot)}`);
    if (b.box != null && !(plainObject(b.box) && ['x', 'y', 'w', 'h'].every(k => num(b.box[k])) && b.box.w > 0 && b.box.h > 0)) bad('block.box', `box is { x, y, w, h } in frame px — got ${show(b.box)}`);
    if (b.enter != null && b.enter !== 'none' && b.enter !== 'pop') bad('block.enter', `enter must be 'none' or 'pop' — got ${show(b.enter)}`);
    if (def.check) def.check(b, m => bad('block', m));
    const objects = (o, path) => {
      if (Array.isArray(o)) o.forEach((x, n) => objects(x, `${path}[${n}]`));
      else if (plainObject(o))
        for (const k of Object.keys(o)) {
          if (k === 'object' && typeof o[k] === 'string' && !R.objects.has(o[k])) bad(`${path}.object`, `no object ${show(o[k])} in the library${near(o[k], R.objects.names())} (have: ${R.objects.names().join(', ')})`);
          else if (typeof o[k] === 'object') objects(o[k], `${path}.${k}`);
        }
    };
    objects(b, 'block');
  }

  // ══════════════════════════ evaluate: tracks → numbers ═════════════════════
  /** A mark's number for one property (resolved through `look`, which fills ref.x / y / size). */
  function markValue(ref, prop, tr, look) {
    look(ref);
    return prop === 'x' ? ref.x : prop === 'y' ? ref.y : ref.size / (tr.size || ref.size);
  }
  /** A channel at time T (dflt without one). Values may be marks. */
  function chan(ch, T, dflt, prop, tr, look) {
    if (!ch) return dflt;
    if (ch.rows === null) return ch.c;
    const r = ch.rows,
      n = r.length,
      v = x => (typeof x === 'number' ? x : markValue(x, prop, tr, look));
    if (T <= r[0][0]) return v(r[0][1]);
    for (let i = 1; i < n; i++) {
      const b = r[i];
      if (T <= b[0]) {
        const a = r[i - 1],
          va = v(a[1]);
        return va + (v(b[1]) - va) * b[2]((T - a[0]) / (b[0] - a[0])); // two keys at one time never get here: T > a[0] = b[0]
      }
    }
    return v(r[n - 1][1]);
  }
  let refGen = 0; // bumped whenever a mark resolves to new numbers: a path through marks is sampled again
  /** The spline through a path's points, sampled densely once (and again when a mark in it moves). */
  function pathOf(tr, look) {
    const P = tr.path;
    if (P.d && P.gen === refGen) return P;
    const pts = P.pts.map(p => (Array.isArray(p) ? p : (look(p), [p.x, p.y])));
    P.d = R.spline.sample(pts, false, 4);
    P.L = R.spline.lengths(P.d);
    P.gen = refGen;
    return P;
  }
  /** The point `s` px along a sampled path → P.x, P.y (no allocation). */
  function locate(P, s) {
    const L = P.L,
      d = P.d;
    let lo = 1,
      hi = L.length - 1;
    s = clamp(s, 0, L[hi]);
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (L[mid] < s) lo = mid + 1;
      else hi = mid;
    }
    const seg = L[lo] - L[lo - 1],
      k = seg > 0 ? (s - L[lo - 1]) / seg : 0,
      a = d[lo - 1],
      b = d[lo];
    P.x = a[0] + (b[0] - a[0]) * k;
    P.y = a[1] + (b[1] - a[1]) * k;
  }
  /** Position and direction at u (0…1 of the path's length) → P.x, P.y, P.angle. */
  function along(tr, u, look) {
    const P = pathOf(tr, look),
      total = P.L[P.L.length - 1],
      s = clamp(u) * total,
      e = Math.min(6, total / 2); // the direction over ±6 px of arc: smooth, where a single segment's would step
    locate(P, s + e);
    const x1 = P.x,
      y1 = P.y;
    locate(P, s - e);
    const x0 = P.x,
      y0 = P.y;
    locate(P, s);
    P.angle = x1 === x0 && y1 === y0 ? 0 : Math.atan2(y1 - y0, x1 - x0);
    return P;
  }
  /** Where in its cycle a cycle is at T, in cycles. */
  function phaseOf(c, T, tr) {
    if (c.period) return (T - tr.from) / c.period + c.phase;
    const B = R.beats && typeof R.beats.at === 'function' ? R.beats.at(T) : null; // modules/beats.js, when it is in the build
    if (B && num(B.beat)) return (B.beat + (B.phase || 0)) / c.beats + c.phase;
    throw new Error(`track '${tr.id}': cycle.${c.p}.beats needs the beat grid (modules/beats.js), and there is none — write period: <seconds> instead`);
  }
  /** The leader's position averaged over the follow-through taps → f.x, f.y. */
  function followPos(tr, T, look) {
    const f = tr.follow,
      L = f.leader,
      o = L.scratch;
    let x = 0,
      y = 0;
    for (let j = 0; j < f.taps.length; j++) {
      const tp = f.taps[j];
      const t = T - tp[0];
      raw(L, RT.loop && t < 0 ? t + RT.loop : t, look, o); // a loop's leader was where it is at the end, before 0
      x += tp[1] * o.x;
      y += tp[1] * o.y;
    }
    f.x = x;
    f.y = y;
  }
  /** Where a track is at T before its entrance and exit shape it: o.x, y, rot, scale, alpha, draw. */
  function raw(tr, T, look, o) {
    const K = tr.keys;
    let x, y;
    let rot = chan(K.rot, T, 0, 'rot', tr, look);
    if (tr.follow) {
      followPos(tr, T, look);
      x = tr.follow.x + chan(K.x, T, 0, 'x', tr, look);
      y = tr.follow.y + chan(K.y, T, 0, 'y', tr, look);
    } else if (tr.path) {
      const P = along(tr, chan(tr.path.along, T, 0, 'along', tr, look), look);
      x = P.x;
      y = P.y;
      if (tr.orient) rot += P.angle;
    } else {
      x = chan(K.x, T, tr.cx, 'x', tr, look);
      y = chan(K.y, T, tr.cy, 'y', tr, look);
    }
    let scale = chan(K.scale, T, 1, 'scale', tr, look),
      alpha = chan(K.alpha, T, 1, 'alpha', tr, look);
    if (tr.cycle)
      for (let j = 0; j < tr.cycle.length; j++) {
        const c = tr.cycle[j],
          v = c.amp * Math.sin(TAU * phaseOf(c, T, tr));
        if (c.p === 'x') x += v;
        else if (c.p === 'y') y += v;
        else if (c.p === 'scale') scale += v;
        else if (c.p === 'rot') rot += v;
        else alpha += v;
      }
    o.x = x;
    o.y = y;
    o.rot = rot;
    o.scale = scale;
    o.alpha = clamp(alpha);
    o.draw = clamp(chan(K.k, T, 1, 'k', tr, look));
    return o;
  }
  /** How an entrance (in) or an exit (!in) of `type` shapes scale and alpha at progress k → [scale, alpha]. */
  const SHAPE = [1, 1];
  function shape(type, k, isIn, id) {
    SHAPE[0] = SHAPE[1] = 1;
    if (type === 'none' || k >= 1) return SHAPE;
    const M = R.ext && R.ext('motion'); // the active motion signature shapes entrances when that module is in the build
    if (M && typeof M.envelope === 'function') {
      const r = M.envelope(isIn ? 'enter' : 'exit', type, k, id);
      if (r) {
        SHAPE[0] = r.scale == null ? 1 : r.scale;
        SHAPE[1] = r.alpha == null ? 1 : r.alpha;
        return SHAPE;
      }
    }
    if (type === 'pop') {
      SHAPE[0] = isIn ? lerp(0.72, 1, ease.outBack(k)) : lerp(0.86, 1, ease.outCubic(k));
      SHAPE[1] = isIn ? clamp(k * 2.2) : R.smooth(k);
    } else if (type === 'fade') SHAPE[1] = R.smooth(k);
    else if (type === 'scale') {
      SHAPE[0] = isIn ? ease.outBack(k) : ease.outCubic(k);
      SHAPE[1] = k > 0 ? 1 : 0;
    }
    return SHAPE;
  }
  /** Everything about a track at global time T, written into K (see the reference). */
  function evaluate(tr, T, look, K) {
    T = wrapT(T);
    raw(tr, T, look, K);
    const sig = R.motion ? R.motion.sig() : null,
      Th = sig && sig.n > 1 ? R.motion.hold(T, sig.n) : T, // a signature on twos steps the entrance and the exit too
      e = tr.enter,
      x = tr.exit,
      live = T >= tr.from && (T < tr.to || (tr.end && T <= tr.to)),
      kin = !live || Th < e.at ? 0 : e.type === 'none' || !(e.dur > 0) ? 1 : clamp((Th - e.at) / e.dur),
      xe = x.at + x.dur,
      kout = !live || Th >= xe ? (tr.end && x.type === 'none' && live ? 1 : 0) : x.type === 'none' || !(x.dur > 0) || Th < x.at ? 1 : clamp((xe - Th) / x.dur);
    K.T = T;
    K.t = T - tr.from;
    K.p = tr.cycles ? R.fract((tr.cycles * K.t) / tr.life) : clamp(K.t / tr.life);
    K.enter = kin;
    K.exit = kout;
    K.k = Math.min(kin, kout);
    let s = shape(e.type, kin, true, tr.id);
    K.scale *= s[0];
    K.alpha *= s[1];
    s = shape(x.type, kout, false, tr.id);
    K.scale *= s[0];
    K.alpha *= s[1];
    if (tr.pulse != null) K.scale *= R.motion.pulseScale(tr.pulse, T);
    K.visible = live && K.k > 0 && K.alpha > 0 && K.scale !== 0;
    return K;
  }
  /** Reel.tracks.state for a compiled set: a fresh plain object. */
  function stateOf(set, id, T, look) {
    const tr = set.byId.get(id);
    if (!tr) {
      const ids = set.tracks.map(t => t.id);
      throw new Error(`Reel.tracks.state(${show(id)}): no such track${typeof id === 'string' ? near(id, ids) : ''} — ${ids.length ? `this video has ${ids.map(x => `'${x}'`).join(', ')}` : 'this video has no tracks'}`);
    }
    const t = num(T) ? T : R.timeAt(T),
      o = { id, layer: tr.layer, depth: tr.depth, from: tr.from, to: tr.to };
    return evaluate(tr, t, look || noLook, o);
  }
  const noLook = r => {
    if (!num(r.x)) throw new Error(`a track that moves to ${r.what} needs the player: marks are measured on a rendered frame — ask Reel.tracks.state(id, T) after boot`);
  };

  // ══════════════════════════ the player: hooks and painting ═════════════════
  const RT = {
    set: null, // the compiled tracks of the video that booted
    on: false,
    layers: { under: [], over: [], hud: [] },
    hidden: new Set(),
    tr: [], // per scene: the cut into it — { dur, intro, ease, moves }
    held: { T: NaN, m: null }, // the world matrix of the scene that owns the frame, for over tracks drawn after the composite
    ink: [], // per scene: its S.ink as its last render saw it, and when
    inkT: [],
    hud: { T: NaN, i: -1, v: '', mixed: false },
    marking: 0, // > 0 while a scene is rendered aside to measure a mark
    loop: 0, // //@loop on: the video's length — a time at or past the end is the same instant as the start
  };
  /**
   * A loop has no end: the outgoing picture of the cut into scene 1 is the last scene at D + local, and the frame at D is
   * the frame at 0. Tracks are functions of the loop's time, so both read the track at T − D.
   */
  const wrapT = T => (RT.loop && T >= RT.loop - 1e-9 ? T - RT.loop : T);
  /** A mark's numbers, measured on the scene it is in (Reel.marks: cached, per canvas size). */
  function resolveRef(ref) {
    const k = R.state.scale || 1;
    if (ref.k === k) return ref;
    if (ref.busy) throw new Error(`a track moves to ${ref.what}, and that scene asks where the track is while it is being measured (does a world hook look at the track?) — the mark cannot depend on the track that moves to it`);
    let all;
    ref.busy = true;
    RT.marking++; // the scene is measured on its own: no track paints into it (marks of tracks are not its marks)
    try {
      all = R.marks(ref.i, { at: ref.when == null ? undefined : ref.when, raw: !ref.frame });
    } finally {
      RT.marking--;
      ref.busy = false;
    }
    const items = all.filter(it => it.track == null && it.w > 0 && it.h > 0),
      want = ref.at.toLowerCase(),
      list = QA_KINDS.includes(ref.at) ? items.filter(it => it.kind === ref.at) : items.filter(it => it.text && String(it.text).toLowerCase().includes(want)),
      it = list[ref.nth - 1];
    if (!it) {
      const seen = items.map(x => (x.text ? `${x.kind} “${String(x.text).slice(0, 30)}”` : x.kind)).filter((x, n, a) => a.indexOf(x) === n);
      throw new Error(`a track moves to ${ref.what}${ref.when == null ? ' (its end)' : ` at ${sec(ref.when)} s`}, and that scene reports ${list.length ? `only ${list.length} of them` : 'none'} — it has ${seen.length ? seen.join(', ') : 'no marks'}`);
    }
    ref.x = it.x + it.w / 2;
    ref.y = it.y + it.h / 2;
    ref.size = Math.max(it.w, it.h);
    ref.k = k;
    refGen++;
    return ref;
  }
  /** The cut into scene i, summarised once: does it move pixels, how long, how eased. */
  function cutInto(i) {
    let c = RT.tr[i];
    if (!c) {
      const spec = R.internals.transitionFor(i);
      c = RT.tr[i] = { dur: spec.duration, intro: spec.intro !== false, ease: spec.ease, moves: moves(spec) };
    }
    return c;
  }
  /**
   * Does a transition spec move the scenes' pixels? Its own `moves`, else its function's (Reel.transitions.<type>.moves).
   * Without either it is a mask, as every transition of the engine and the style kit is but push, slide, match and morph.
   */
  function moves(spec) {
    if (!spec) return false;
    if (spec.moves != null) return !!spec.moves;
    const fn = R.transitions && R.transitions[spec.type];
    return !!(fn && fn.moves);
  }
  /** While a pixel-moving cut into scene i runs (local: scene i's time), the over tracks are drawn after the composite. */
  function held(i, local) {
    if (!RT.layers.over.length) return false;
    const c = cutInto(i);
    return c.moves && local < c.dur && (i > 0 || c.intro);
  }
  /** The ink a hud track takes at T: the owner's, mixed from the outgoing scene's through the cut (RT.hud.mixed). */
  function hudInk(i, local, T) {
    const H_ = RT.hud;
    if (H_.T === T && H_.i === i) return H_.v;
    const own = Math.abs(RT.inkT[i] - wrapT(T)) < 1e-6 ? RT.ink[i] : R.internals.scene(i).ink,
      prev = i > 0 ? i - 1 : RT.loop && R.SCENES > 1 ? R.SCENES - 1 : -1; // a loop's scene 1 is cut into from the last scene
    let v = own;
    if (prev >= 0) {
      const c = cutInto(i);
      if (local < c.dur && (i > 0 || c.intro) && Math.abs(RT.inkT[prev] - wrapT(T)) < 1e-6 && RT.ink[prev] !== own) v = R.mix(RT.ink[prev], own, R.E(c.ease)(local / c.dur));
    }
    H_.T = T;
    H_.i = i;
    H_.v = v;
    H_.mixed = v !== own;
    return v;
  }
  // frame matrices [a, b, c, d, e, f] (x' = a x + c y + e, y' = b x + d y + f): A after B, and the inverse
  const mul = (A, B) => [
    A[0] * B[0] + A[2] * B[1],
    A[1] * B[0] + A[3] * B[1],
    A[0] * B[2] + A[2] * B[3],
    A[1] * B[2] + A[3] * B[3],
    A[0] * B[4] + A[2] * B[5] + A[4],
    A[1] * B[4] + A[3] * B[5] + A[5],
  ];
  const inv = M => {
    const det = M[0] * M[3] - M[1] * M[2];
    const n = [M[3], -M[1], -M[2], M[0], M[2] * M[5] - M[3] * M[4], M[1] * M[4] - M[0] * M[5]];
    return n.map(v => v / det);
  };
  /**
   * A depth other than 1: rescale the camera's move found on ctx — zoom^d and the travel of the frame centre × d; a roll
   * and a shake stay whole (a camera turns and shakes every distance alike). When modules/camera.js drew this content,
   * its own layer matrix for depth d replaces its depth-1 matrix (whatever lies around it — the base scale, a pixel
   * style's whole-art-pixel snap — is kept), so a track at the background's depth moves with the background.
   */
  function parallax(ctx, d, S) {
    const m = R.qa.matrix(ctx),
      base = R.qa.base(ctx) || [1, 1],
      set = M => ctx.setTransform(base[0] * M[0], base[1] * M[1], base[0] * M[2], base[1] * M[3], base[0] * M[4], base[1] * M[5]);
    if (Math.abs(m[0] - 1) + Math.abs(m[1]) + Math.abs(m[2]) + Math.abs(m[3] - 1) + Math.abs(m[4]) + Math.abs(m[5]) < 1e-9) return; // no camera
    const cam = R.camera;
    if (S && cam && typeof cam.matrix === 'function' && cam.core && cam.core.rig(S.i)) {
      const m1 = cam.matrix(S, 1);
      // the content is under the camera's depth-1 matrix (same zoom and turn): swap it for depth d's
      const off = Math.abs(m[0] - m1[0]) + Math.abs(m[1] - m1[1]) + Math.abs(m[2] - m1[2]) + Math.abs(m[3] - m1[3]);
      if (off < 1e-6 * (1 + Math.abs(m1[0]) + Math.abs(m1[1]))) return set(mul(mul(m, inv(m1)), cam.matrix(S, d)));
    }
    const [a, b, c, , e, f] = m,
      s = Math.hypot(a, b),
      th = Math.atan2(b, a),
      sd = Math.pow(s, d),
      cx = W / 2,
      cy = H / 2,
      mx = a * cx + c * cy + e, // where the world transform puts the frame's centre
      my = b * cx + m[3] * cy + f,
      gx = cx + (mx - cx) * d,
      gy = cy + (my - cy) * d,
      na = sd * Math.cos(th),
      nb = sd * Math.sin(th);
    // M_d = translate(g) · rotate(th) · scale(sd) · translate(−centre)
    set([na, nb, -nb, na, gx - na * cx + nb * cy, gy - nb * cx - na * cy]);
  }

  /** The scene-like context a track paints with (see the reference: K.S). Made once per track. */
  function proxyOf(tr) {
    if (tr.P) return tr.P;
    const P = {
      track: tr.id,
      i: 0,
      scene: null,
      ink: '#000000',
      mixed: false, // the ink is a cut's mix (hud, held): objects paint live
      ctx: null,
      t: 0,
      T: 0,
      p: 0,
      dur: tr.life,
      start: tr.from,
      timeScale: 1,
      W,
      H,
      cx: W / 2,
      cy: H / 2,
      def: {},
      state: null,
      words: [],
      blocks: tr.block ? [tr.block] : null,
      get style() {
        return R.internals.styleOf(P.i);
      },
      get pal() {
        return P.style.palette;
      },
      get paint() {
        return P.style.paint;
      },
      /** a block track's slot is cut from the fixed stage: a scene's own would change at a cut (an actor comes or goes) */
      get stage() {
        return R.ZONES.stage;
      },
      get beat() {
        return R.beats ? R.beats[P.i] : null;
      },
      at: spec => trackAt(tr, spec),
      text: (ctx, str, x, y, o) => R.blocks.text(ctx, P, str, x, y, o),
      obj: (ctx, name, x, y, size, o) => R.objects.draw(ctx, P, name, x, y, size, o),
      mark(...a) {
        const ctx = typeof a[0] === 'string' ? P.ctx : a.shift();
        R.qa.add(Object.assign({ kind: a[0], x: a[1], y: a[2], w: a[3], h: a[4], scene: P.i }, a[5]), ctx);
      },
      rng: name => R.rng(R.seedOf(R.seed, 'track', tr.id, name == null ? '' : name)),
      seed: name => R.seedOf(R.seed, 'track', tr.id, name == null ? '' : name),
      seg: (a, b, e) => R.E(e)(R.prog(P.t, P.at(a), P.at(b))),
      vis: (a, b, f = 0.35) => Math.min(R.smooth(R.prog(P.t, P.at(a), P.at(a) + f)), 1 - R.smooth(R.prog(P.t, P.at(b) - f, P.at(b)))),
      keys: frames => R.keys(P.t, frames.map(r => [P.at(r[0])].concat(r.slice(1)))),
      spring: (a, o) => R.spring(P.t - P.at(a), o),
      sprite: (key, w, h, draw) => R.sprite(`track:${tr.id}:${key}`, w, h, draw),
    };
    return (tr.P = P);
  }
  /** Seconds since the track's `from` of a time written inside it: a number is that already; '@start' / '@end' (± s) are the track's; anything else a global spec. */
  function trackAt(tr, spec) {
    if (num(spec)) return spec;
    let v = tr.at.get(spec);
    if (v === undefined) {
      const m = /^\s*@(start|end)\s*(?:([+-])\s*(\d*\.?\d+))?\s*$/.exec(String(spec));
      v = m ? (m[1] === 'start' ? 0 : tr.life) + (m[2] ? (m[2] === '-' ? -1 : 1) * +m[3] : 0) : R.timeAt(spec) - tr.from;
      tr.at.set(spec, v);
    }
    return v;
  }
  /** K: one per track, reused every frame. */
  function kOf(tr) {
    if (tr.K) return tr.K;
    const K = {
      id: tr.id,
      t: 0,
      T: 0,
      p: 0,
      k: 1,
      enter: 1,
      exit: 1,
      x: 0,
      y: 0,
      scale: 1,
      rot: 0,
      alpha: 1,
      draw: 1,
      visible: false,
      size: tr.size,
      color: tr.color,
      W,
      H,
      S: null,
      at: spec => trackAt(tr, spec),
      seg: (a, b, e) => R.E(e)(R.prog(K.t, K.at(a), K.at(b))),
      /** translate to (x, y), rotate, scale and fade: then paint the track around (0, 0) */
      apply(ctx) {
        ctx.translate(K.x, K.y);
        if (K.rot) ctx.rotate(K.rot);
        if (K.scale !== 1) ctx.scale(K.scale, K.scale);
        ctx.globalAlpha *= K.alpha;
      },
      /** tell the layout QA what the track painted, in the coordinates it painted with */
      mark(x, y, w, h) {
        if (K.S) K.S.mark('figure', x, y, w, h);
      },
    };
    return (tr.K = K);
  }

  /** Paint one layer's tracks at T into ctx. i: the scene whose context they take (QA, ink); S: the scene drawn, if
   * any; mixed: the ink is a cut's mix — a new colour every frame, so objects paint live rather than into a sprite each. */
  function paintLayer(list, ctx, T, i, ink, S, mixed, own) {
    T = wrapT(T);
    // a track a plane shows (modules/multiplane.js: planes: [{ track: 'id', depth }]) is painted by that plane in that scene
    const claimed = !own && R.multiplane && R.multiplane.claimed;
    for (let n = 0; n < list.length; n++) {
      const tr = list[n];
      if (T < tr.from || T > tr.to || (T === tr.to && !tr.end) || RT.hidden.has(tr.id) || (claimed && claimed(tr.id, i))) continue;
      const K = evaluate(tr, T, resolveRef, kOf(tr));
      if (!K.visible) continue;
      const P = proxyOf(tr);
      P.i = i;
      P.scene = S;
      P.ink = ink;
      P.mixed = !!mixed;
      P.ctx = ctx;
      P.t = K.t;
      P.T = T;
      P.p = K.p;
      K.S = P;
      const qa = R.qa,
        items = qa.on && !qa.mute && !qa.bake ? qa.items : null,
        n0 = items ? items.length : 0;
      ctx.save();
      try {
        if (tr.layer !== 'hud' && tr.depth !== 1) parallax(ctx, tr.depth, S);
        PAINT[tr.kind](tr, ctx, K, P);
      } catch (e) {
        if (e && typeof e === 'object' && typeof e.message === 'string' && !e.message.startsWith(`track '${tr.id}'`)) {
          try {
            e.message = `track '${tr.id}' (${tr.kind}): ${e.message}`;
          } catch (x) {
            /* a frozen error keeps its message */
          }
        }
        throw e;
      } finally {
        ctx.restore();
      }
      if (items) for (let k = n0; k < items.length; k++) tag(items[k], tr);
    }
  }
  /** What a track reported to the layout QA carries its name and layer: the messages say "the track 'moon' figure",
   * "the over track 'moon' covers the figure label …" (sheet.py reads what lies on top from the order of the reports). */
  function tag(it, tr) {
    if (it.track != null) return;
    it.track = tr.id;
    it.layer = tr.layer;
    it.block = it.block && it.block !== `track '${tr.id}'` ? `track '${tr.id}' ${it.block}` : `track '${tr.id}'`;
  }
  /** A figure mark around (K.x, K.y), turned with the track. */
  function markBox(ctx, K, P, w, h) {
    if (!R.qa.on || K.alpha < 0.5) return;
    const s = Math.abs(K.scale);
    R.qa.add({ kind: 'figure', scene: P.i, x: K.x - (w * s) / 2, y: K.y - (h * s) / 2, w: w * s, h: h * s }, ctx, K.rot ? { rot: K.rot, x: K.x, y: K.y } : null);
  }
  const PAD = 1.5; // a sprite is this much larger than the object: brushes, shadows and the pop's overshoot spill past its box
  const PAINT = {
    object(tr, ctx, K, P) {
      const size = tr.size;
      markBox(ctx, K, P, size, size); // under the layer's transform, before the object's own
      ctx.translate(K.x, K.y);
      if (K.rot) ctx.rotate(K.rot);
      if (!tr.sprite || P.mixed) {
        if (K.scale !== 1) ctx.scale(K.scale, K.scale);
        ctx.globalAlpha *= K.alpha;
        P.obj(ctx, tr.object, 0, 0, size, { k: K.draw, colors: tr.colors, params: tr.params });
      } else {
        // painted once at the resolution it is seen at (in steps of a quarter), then moved as a bitmap
        const tf = ctx.getTransform(),
          seen = Math.hypot(tf.a, tf.b) * Math.abs(K.scale),
          res = Math.max(0.25, Math.ceil(seen * 4) / 4),
          side = Math.min(2048, Math.ceil(size * PAD * res)),
          px = side / (size * PAD),
          style = P.style,
          img = R.sprite(`track:${tr.look}:${style.id}:${P.ink}:${size}:${side}`, side, side, c => {
            c.setTransform(px, 0, 0, px, side / 2, side / 2);
            c.__scale = px;
            P.obj(c, tr.object, 0, 0, size, { k: 1, colors: tr.colors, params: tr.params });
          });
        if (K.scale !== 1) ctx.scale(K.scale, K.scale);
        ctx.globalAlpha *= K.alpha;
        const half = (size * PAD) / 2;
        ctx.drawImage(img, -half, -half, half * 2, half * 2);
      }
    },
    text(tr, ctx, K, P) {
      const o = tr.textOpts;
      o.k = K.draw;
      o.alpha = K.alpha < 1 ? K.alpha : null; // only a fading label is unsettled: the QA judges the contrast of the rest
      if (!K.rot && K.scale === 1) P.text(ctx, tr.text, K.x, K.y, o);
      else {
        ctx.translate(K.x, K.y);
        if (K.rot) ctx.rotate(K.rot);
        ctx.scale(K.scale, K.scale);
        P.text(ctx, tr.text, 0, 0, o);
      }
    },
    draw(tr, ctx, K, P) {
      ctx.save();
      let r;
      try {
        r = tr.draw(ctx, K);
      } finally {
        ctx.restore();
      }
      if (r && typeof r === 'object' && [r.x, r.y, r.w, r.h].every(num)) {
        if (R.qa.on && K.alpha >= 0.5) R.qa.add({ kind: 'figure', scene: P.i, x: r.x, y: r.y, w: r.w, h: r.h }, ctx);
      } else if (tr.size) markBox(ctx, K, P, tr.size, tr.size);
    },
    block(tr, ctx, K, P) {
      const b = tr.block,
        def = R.blocks.types[b.type],
        box = tr.box,
        cx = box.x + box.w / 2,
        cy = box.y + box.h / 2;
      if (K.x !== cx || K.y !== cy || K.rot || K.scale !== 1) {
        ctx.translate(K.x, K.y);
        if (K.rot) ctx.rotate(K.rot);
        if (K.scale !== 1) ctx.scale(K.scale, K.scale);
        ctx.translate(-cx, -cy);
      }
      if (K.alpha < 1) ctx.globalAlpha *= K.alpha;
      const tm = R.blocks.timing(P, b);
      R.qa.add({ kind: 'block', scene: P.i, block: b.type, x: box.x, y: box.y, w: box.w, h: box.h }, ctx);
      let inner = box;
      if (b.title) {
        R.blocks.text(ctx, P, b.title, cx, box.y + 34, { size: 56, maxWidth: box.w, maxLines: 1, k: R.blocks.pop(P, tm.T - 0.25), box, block: b.type, accent: R.blocks.color(P, 'accent') });
        inner = tr.inner || (tr.inner = { x: box.x, y: box.y + 96, w: box.w, h: box.h - 96 });
      }
      def.draw(ctx, P, b, inner, tm.T, tm.ev);
    },
  };
  /** The sound effects the tracks ask for, on the video's timeline: [{ t, fx, gain, pitch, pan }]. */
  function sounds(set) {
    const out = [];
    for (const tr of set.tracks)
      for (const e of tr.sfx) {
        const t = e.when === 'enter' ? tr.enter.at : e.when === 'exit' ? tr.exit.at : e.t;
        if (num(t)) out.push({ t, fx: e.fx, gain: e.gain, pitch: e.pitch, pan: e.pan });
      }
    return out;
  }

  R.tracks = {
    /** { name: moves? } for every transition this build has — read when asked, so one a scene file registers is in it. */
    get MOVES() {
      const out = {};
      for (const k of Object.keys(R.transitions || {})) out[k] = moves({ type: k });
      return out;
    },
    compile,
    moves,
    /** Every track of the video that booted: [{ id, kind, layer, depth, from, to }]. */
    get list() {
      return RT.set ? RT.set.tracks.map(t => ({ id: t.id, kind: t.kind, layer: t.layer, depth: t.depth, from: t.from, to: t.to })) : [];
    },
    /** Where a track is at T (global seconds, or a global spec): { x, y, scale, rot, alpha, k, enter, exit, visible, t, p, … }. */
    state(id, T) {
      if (!RT.set) throw new Error(`Reel.tracks.state(${show(id)}): the player has not booted — ask from a hook, or once the video is ready`);
      return stateOf(RT.set, id, T, resolveRef);
    },
    /**
     * A //@loop on video's seam, from the tracks' side: [{ layer, what }] for every track that is not where it was at 0 s
     * an instant before the end (keys that go somewhere, a cycle that does not fit, an exit before the end). [] when all close.
     */
    closes() {
      const out = [];
      if (!RT.set) return out;
      const D = R.DURATION,
        r = v => +(+v).toFixed(3);
      for (const tr of RT.set.tracks) {
        const a = stateOf(RT.set, tr.id, D - 1e-6, resolveRef),
          b = stateOf(RT.set, tr.id, 0, resolveRef),
          diff = [];
        if (!a.visible && !b.visible) continue;
        if (a.visible !== b.visible) diff.push(a.visible ? 'it is on screen at the end and not at 0 s' : 'it is on screen at 0 s and not at the end');
        else {
          if (Math.hypot(a.x - b.x, a.y - b.y) > 0.5) diff.push(`x, y [${r(a.x)}, ${r(a.y)}] at the end, [${r(b.x)}, ${r(b.y)}] at 0 s`);
          if (Math.abs(a.scale - b.scale) > 1e-3) diff.push(`scale ${r(a.scale)} → ${r(b.scale)}`);
          if (Math.abs(a.rot - b.rot) > 1e-3) diff.push(`rot ${r(a.rot)} → ${r(b.rot)}`);
          if (Math.abs(a.alpha - b.alpha) > 0.01) diff.push(`alpha ${r(a.alpha)} → ${r(b.alpha)}`);
          if (Math.abs(a.draw - b.draw) > 0.01) diff.push(`k ${r(a.draw)} → ${r(b.draw)}`);
        }
        if (diff.length)
          out.push({
            layer: `the ${tr.layer} track '${tr.id}'`,
            what: `${diff.join(', ')} — the wrap jumps: end its keys where they start, give it a cycle (it snaps to whole cycles over the loop), or let it exit and enter`,
          });
      }
      return out;
    },
    /**
     * Paint one track at T into ctx under ctx's transform, for scene S — modules/multiplane.js paints the track a plane
     * shows this way (its own layer skips it in that scene: Reel.multiplane.claimed). Nothing when the track is not on at T.
     */
    paint(ctx, id, T, S) {
      const tr = RT.set && RT.set.byId.get(id);
      if (!tr) throw new Error(`Reel.tracks.paint(${show(id)}): no such track${RT.set ? '' : ' — the video has no tracks'}`);
      paintLayer([tr], ctx, T, S.i, S.ink, S, false, true);
    },
    /** Leave tracks out of the picture (tests measure a track against the frame without it). null brings all back. → the hidden ids. */
    hide(id, on = true) {
      if (id == null) RT.hidden.clear();
      else
        for (const x of [].concat(id)) {
          if (RT.set && !RT.set.byId.has(x)) throw new Error(`Reel.tracks.hide: no track ${show(x)}`);
          if (on) RT.hidden.add(x);
          else RT.hidden.delete(x);
        }
      R.state.lastKey = null; // the same t is another picture now
      return Array.from(RT.hidden);
    },
  };

  R.extend({
    id: 'tracks',
    order: 30,
    about: 'tracks: layers on the video\'s timeline (an object, a label, a draw() or a block) that live across scene cuts — keyframes, paths, follow-through, cycles; under / over the scene\'s world or on the hud',
    keys: { video: ['tracks'], meta: ['loop'] },
    // the vocabulary, for the generated catalog in CLAUDE.md (the defaults are read off the constants compile() uses)
    catalog: [
      {
        title: "Track keys (`tracks: [ … ]` next to `scenes`; every time is on the video's timeline)",
        columns: ['key', 'default', 'what it does'],
        rows: [
          ['id', 'required', 'a name, unique: `follow`, `Reel.tracks.state(id, T)` and the layout QA name the track by it'],
          ['from, to', "0 · the video's end", "global times: seconds, `'3:@word'` (scene 3, counted from 1), `'3:1.5'`, `'@start'`, `'@end'`, `'@bar#4'` (the beat grid, counted over the video)"],
          ['layer', "'over'", "`'under'` · `'over'` · `'hud'` — where it is painted (the next table)"],
          ['depth', '1', 'world layers under a camera: 1 moves with the content, 0 is at infinity, 2 is foreground (zoom^depth, travel × depth); a hud track has none'],
          [
            'object · text · draw · block',
            'one of them',
            `what it shows: \`object\` a library name, painted once into a sprite and moved as a bitmap · \`text\` a label that fits itself · \`draw(ctx, K)\` your own paint (return { x, y, w, h } or call K.mark, for the QA) · \`block\` { type: 'counter', … } on the track's own clock (seconds since \`from\`), in block.box or block.slot of the stage`,
          ],
          [
            'size, color, colors, params, textStyle, sprite',
            `${OBJECT_SIZE} (object) · ${TEXT_SIZE} (text) · sprite: true`,
            `px; a colour or a palette role; the object's colour slots; its parameters; a text track's { ${TEXT_STYLE.join(', ')} }; sprite: false paints an object live on every frame`,
          ],
          [
            'keys',
            '—',
            `{ ${PROPS.join(', ')} }: a number, or keyframes [[time, value, ease], …] (ease 'ioCubic'); x, y and scale may name a layout-QA mark { at: 'figure' or words of a label, scene: N, nth, when } — "fly to the sun of scene 3"; k is the drawing progress 0…1`,
          ],
          [
            'path, along, orient',
            "along: from → to, 'ioSine' · orient: false",
            'a smooth spline through [x, y] points (or marks); along [[time, 0…1, ease], …] is how far along it; orient: true turns the track to its direction of travel. No keys.x / keys.y beside it',
          ],
          [
            'cycle',
            '—',
            `{ ${CYCLED.join(' | ')}: { amp, period, phase } }: amp · sin(2π (t / period + phase)) on top of the keys (\`beats\` instead of \`period\` with the beat grid); a number n runs K.p n times over the track's life. Under //@loop on every period closes over the video`,
          ],
          [
            'enter, exit',
            `enter 'pop' ${ENTER} s from \`from\` · exit 'fade' ${EXIT} s, ending at \`to\``,
            `${ENVELOPES.map(x => `'${x}'`).join(' ')}, or { type, at, dur }. A track that lasts to the video's end exits 'none'; under //@loop on one that is there at 0 s enters 'none'`,
          ],
          ['follow', `lag ${LAG} s`, "{ track: 'id', lag } or 'id': trails the leader by `lag` seconds, smoothed (it cuts the corners the leader turns); keys.x / keys.y are offsets from there"],
          ['sfx', "at: 'enter'", "[{ at: 'enter' | 'exit' | <time>, fx: 'pop', gain, pitch, pan }]: joins the video's sound effects"],
          ['pulse', '—', "`0.06` or { amount, sub: 'beat' | 'bar' | 'half' | 'onset', decay, attack }: its scale breathes with the music's pulse (Reel.beats.drive); needs a beat grid"],
        ],
      },
      {
        title: 'Track layers',
        columns: ['layer', 'where it is painted', 'what a camera does to it'],
        rows: [
          [
            'under',
            'in the world, right after the background: beneath the actor, the blocks, draw() and the title. It covers nothing (the contrast check judges a label over it)',
            'moves it at its `depth`: 1 with the content; 0 at infinity — it rolls and shakes with the camera but neither travels nor zooms; 2 twice the travel',
          ],
          [
            'over',
            "in the world, above the actor, the blocks and draw(), beneath the title: its figure on a block label is a layout error. A mask transition (wipe, dissolve, iris, …) draws it in both pictures; one that moves the pictures — push, slide, match and morph, a cut that says `moves: true`, or a function registered with `.moves = true` — holds it out of both and draws it once over the composite",
            'the same as under',
          ],
          ['hud', 'on the frame, once per frame: above the title, beneath the texture pass and the captions (its figure on the title is a layout error)', 'nothing: it is screen-fixed'],
        ],
        example: [
          'tracks: [',
          "  { id: 'moon', object: 'moon', layer: 'under', depth: 0.4,",
          "    keys: { x: [['@start', 860], ['@end', 220, 'ioSine']], y: [['@start', 700], ['4:@falls', 420, 'outCubic']] } },",
          "  { id: 'trail', object: 'star', size: 90, follow: { track: 'moon', lag: 0.2 }, keys: { y: 90 } },",
          "  { id: 'count', from: '2:0', to: '4:@end', block: { type: 'counter', to: 100, dur: 6, unit: 'metres', at: 0.3 } },",
          "  { id: 'tag', text: 'one path', layer: 'hud', from: '3:0', sfx: [{ at: 'enter', fx: 'pop' }], keys: { x: 540, y: 1250 } },",
          ']',
          '',
          "// a track is a function of the video's time: the same in both pictures of a cut, so it never jumps",
        ].join('\n'),
      },
    ],
    validate(video, env) {
      return video && video.tracks != null ? compile(video, env).problems : [];
    },
    boot(env) {
      RT.set = null;
      RT.on = false;
      RT.layers = { under: [], over: [], hud: [] };
      RT.tr = [];
      RT.ink = [];
      RT.inkT = [];
      RT.marking = 0;
      RT.loop = env.meta && env.meta.loop === 'on' ? env.DURATION : 0;
      if (env.video.tracks == null) return;
      const set = compile(env.video, { timeAt: R.timeAt, timeOf: R.timeOf, DURATION: env.DURATION, SCENES: env.SCENES, meta: env.meta });
      if (set.problems.length) throw new Error(set.problems[0] + (set.problems.length > 1 ? ` (and ${set.problems.length - 1} more — \`reely build\` lists them all)` : ''));
      RT.set = set;
      RT.on = set.tracks.length > 0;
      for (const tr of set.tracks) RT.layers[tr.layer].push(tr);
      const fx = sounds(set);
      if (!fx.length) return;
      if (Array.isArray(env.video.sfx)) for (const e of fx) env.video.sfx.push(e);
      else {
        // No sfx list: the director scores the video by itself, and a list would switch that off (audio.js scores only
        // a video without one). Add the tracks' sounds to the score it composed instead.
        const A = R.audio;
        if (!A || typeof A.init !== 'function') return;
        const init = A.init;
        A.init = function () {
          A.init = init;
          const r = init.apply(this, arguments),
            s = A.session;
          if (s && Array.isArray(s.events)) {
            for (const e of fx) if (A.FX[e.fx] && e.t >= 0 && e.t < s.duration) s.events.push(Object.assign({ type: 'fx' }, e));
            s.events.sort((a, b) => a.t - b.t);
            s.events.forEach((e, n) => {
              e.id = n;
            });
          }
          return r;
        };
      }
    },
    // Asked at the start of every frame (and before a scene is warmed): the one moment a mark can be measured without
    // disturbing a picture — Reel.marks paints scenes aside, and a style keeps per-picture state (which background it
    // painted last) that the scenes of this frame then set again.
    transition() {
      // (the sound engine asks for the cuts at boot, before the player is ready: no picture to measure a mark on yet)
      if (RT.on && RT.set.refs.length && R.state.ready) for (const r of RT.set.refs) resolveRef(r);
    },
    under(ctx, S, local) {
      if (!RT.on || RT.marking) return;
      RT.ink[S.i] = S.ink; // right after this scene's background: the ink its style reads on it
      RT.inkT[S.i] = wrapT(S.T);
      if (RT.layers.under.length) paintLayer(RT.layers.under, ctx, S.T, S.i, S.ink, S);
    },
    over(ctx, S, local) {
      if (!RT.layers.over.length || RT.marking) return;
      const out = local >= S.dur && (S.i < R.SCENES - 1 || (RT.loop && R.SCENES > 1)), // the outgoing picture of a transition (a loop's last scene: of the cut into scene 1)
        owner = out ? (S.i + 1) % R.SCENES : S.i;
      if (held(owner, out ? local - S.dur : local)) {
        if (!out) {
          RT.held.T = S.T;
          RT.held.m = R.qa.matrix(ctx);
        }
        return;
      }
      paintLayer(RT.layers.over, ctx, S.T, S.i, S.ink, S);
    },
    post(ctx, F) {
      if (!RT.on) return;
      const T = F.T;
      if (held(F.i, F.local)) {
        ctx.save();
        const m = Math.abs(RT.held.T - T) < 1e-6 ? RT.held.m : null,
          base = R.qa.base(ctx) || [1, 1];
        if (m) ctx.setTransform(base[0] * m[0], base[1] * m[1], base[0] * m[2], base[1] * m[3], base[0] * m[4], base[1] * m[5]);
        paintLayer(RT.layers.over, ctx, T, F.i, hudInk(F.i, F.local, T), R.internals.scene(F.i), RT.hud.mixed);
        ctx.restore();
      }
      if (RT.layers.hud.length) paintLayer(RT.layers.hud, ctx, T, F.i, hudInk(F.i, F.local, T), null, RT.hud.mixed);
    },
  });
})(typeof window !== 'undefined' ? window : globalThis);
