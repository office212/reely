/* modules/worlds.js — living styles: one video that moves between visual universes */
/**
 * A video has one style (//@style). `worlds` hands stretches of it to other styles — "worlds" — and a world change is a
 * transition between universes, not a cut: the same scene is painted in both worlds and composited through a mask that
 * belongs to the change (`via`).
 *
 *   worlds: [{ from: '3:0', to: '5:@end', style: 'pixel', palette: 'arctic' },        video level, global times
 *            { from: '6:@but', style: 'watercolor', via: { type: 'bloom', duration: 1.6 } }]
 *   { …, world: 'watercolor' }  or  world: { style, palette, via, out }                one scene, its whole length
 *
 *   from, to   global times (Reel.timeAt: '3:@word', '3:1.5', seconds, '@end'); from defaults to the video's start, to to
 *              the next world's from (else the video's end). Outside every world the video's own style paints.
 *   style      a style id from styles/ (2D only: realistic and three3d are 3D stages and cannot be a world)
 *   palette    the world's own //@palette (a name from palettes.json, key=value pairs, or 'none' for the style's own
 *              colours); without it the world wears the video's //@palette
 *   via        how the world arrives: { type, duration, ease, …the type's own options } or just the type's name. The
 *              types: bloom (ink soaking through) · pixelate (the old world resolves into blocks, then into the new) ·
 *              paper-tear (alias tear) · scan (a CRT line) · and every transition of the engine (dissolve wipe iris
 *              brush cut push slide; match and morph from modules/morph.js — at a cut only for those that move the
 *              pictures). Default: the mask of the world it enters (watercolor blooms, pixel pixelates, retro scans, …).
 *   out        how the video leaves it again, back to its own style at `to` (default: the world's via)
 *
 * A change at a scene's first instant IS the cut into that scene: the outgoing scene is painted in the old world, the
 * incoming one in the new, through the via (it replaces the style's own cut). A change anywhere else happens under the
 * running scene, from `from` for the via's duration, and must be over before the scene ends.
 *
 * Everything that asks "which style" answers per frame (engine.js: the styleFor hook): the scene's background, blocks,
 * title, actor and decoration, the captions' style, the texture pass (each picture of a change keeps its own), the
 * camera's traits and the sheet border, the motion signature under //@motion style, Reel.palette, the sprites. The layout
 * QA judges a frame in the world that shows most of it (player.layout(t).world names it when it is not the video's own).
 *
 *   Reel.worlds.at(T)      the key of the world that dominates global time T ('flat', 'pixel@arctic', …)
 *   Reel.worlds.plan()     { segments, changes, scenes } as compiled (null without worlds)
 *   Reel.worlds.spans()    per scene [{ world, from, to }] in scene-local seconds — what the cost estimate reports by
 *   Reel.worlds.vias       the world masks: { bloom, pixelate, scan, 'paper-tear' } → render(ctx, B, env)
 */
(function (root) {
  'use strict';
  const R = root.Reel;
  const quote = v => JSON.stringify(v),
    num = v => typeof v === 'number' && isFinite(v),
    plain = v => !!v && typeof v === 'object' && !Array.isArray(v);
  const EPS = 1e-3; // a change this close to a scene's start is the cut into it
  const THREE_D = { realistic: 1, three3d: 1 }; // the 3D stages: a world is a 2D canvas painted twice through a mask

  // ── the world masks ─────────────────────────────────────────────────────
  const fields = new Map();
  function fieldOf(key, build) {
    let f = fields.get(key);
    if (!f) {
      if (fields.size > 6) fields.clear();
      fields.set(key, (f = build()));
    }
    return f;
  }
  /** Small canvas + ImageData that is upscaled into a mask. */
  function scratch(fw, fh) {
    const c = R.makeCanvas(fw, fh),
      x = c.getContext('2d');
    return { c, x, img: x.createImageData(fw, fh) };
  }
  /**
   * bloom — ink soaking through: the new world spreads from a handful of seeded blots whose edges are frayed by noise,
   * each arriving at its own moment; a darker tide line runs just ahead of the wet edge, the way pigment gathers at
   * the rim of a watercolour wash. opts: { blots: 7, rim: 'rgba(96,60,110,.2)' (false: none) }.
   */
  function bloomField(seed, n) {
    return fieldOf('bloom:' + seed + ':' + n, () => {
      const fw = 135,
        fh = 240,
        f = new Float32Array(fw * fh),
        r = R.rng(seed),
        blots = [];
      for (let j = 0; j < n; j++) blots.push({ x: r.range(0.1, 0.9) * fw, y: r.range(0.08, 0.92) * fh, rad: r.range(0.55, 1.15) * fw * 0.62, lag: j === 0 ? 0 : r.range(0.05, 0.4) });
      let hi = 0;
      for (let y = 0; y < fh; y++)
        for (let x = 0; x < fw; x++) {
          const wx = x + (R.noise.fbm2(x * 0.035, y * 0.035, { octaves: 4, seed }) - 0.5) * 34,
            wy = y + (R.noise.fbm2(x * 0.035 + 7.1, y * 0.035 + 3.3, { octaves: 4, seed: seed + 1 }) - 0.5) * 34;
          let best = Infinity;
          for (const b of blots) {
            const v = b.lag + Math.hypot(wx - b.x, wy - b.y) / b.rad;
            if (v < best) best = v;
          }
          best += (R.noise.fbm2(x * 0.16, y * 0.16, { octaves: 2, seed: seed + 2 }) - 0.5) * 0.08; // fibres of the paper
          f[y * fw + x] = best;
          if (best > hi) hi = best;
        }
      for (let i = 0; i < f.length; i++) f[i] /= hi;
      return { f, fw, fh, mask: scratch(fw, fh), rim: scratch(fw, fh) };
    });
  }
  function bloom(ctx, B, env) {
    const o = env.opts || {},
      F = bloomField(env.seed, o.blots || 7),
      f = F.f,
      soft = 0.035,
      band = 0.03,
      k = R.lerp(-soft, 1 + soft + band, env.k),
      md = F.mask.img.data,
      rd = F.rim.img.data,
      rim = o.rim === false ? null : R.parseColor(o.rim || 'rgba(96,60,110,.2)'),
      ra = rim ? 255 * (rim[3] == null ? 1 : rim[3]) * Math.sin(Math.PI * R.clamp(env.k)) : 0;
    for (let i = 0, j = 0; i < f.length; i++, j += 4) {
      md[j + 3] = 255 * R.smooth(R.clamp((k - f[i]) / soft + 0.5));
      if (rim) {
        const d = (k - f[i]) / band; // 0…1 just inside the wet edge
        rd[j] = rim[0];
        rd[j + 1] = rim[1];
        rd[j + 2] = rim[2];
        rd[j + 3] = d > 0 && d < 1 ? ra * Math.sin(Math.PI * d) : 0;
      }
    }
    F.mask.x.putImageData(F.mask.img, 0, 0);
    R.reveal(ctx, B, env, m => m.drawImage(F.mask.c, 0, 0, env.W, env.H), {
      single: true,
      over: rim
        ? c => {
            F.rim.x.putImageData(F.rim.img, 0, 0);
            c.save();
            c.imageSmoothingEnabled = true;
            c.globalCompositeOperation = 'multiply';
            c.drawImage(F.rim.c, 0, 0, env.W, env.H);
            c.restore();
          }
        : null,
    });
  }
  /**
   * pixelate — the old world breaks into blocks that grow to `block` px (default 72), the blocks change colour into the
   * new world's, and shrink again until the new world is sharp. The block sizes step through whole pixels.
   */
  const PX = { c: null, x: null };
  function blocky(ctx, src, b, W, H, alpha) {
    if (b <= 1) {
      if (alpha < 1) ctx.globalAlpha = alpha;
      ctx.drawImage(src, 0, 0, W, H);
      ctx.globalAlpha = 1;
      return;
    }
    const w = Math.max(1, Math.round(W / b)),
      h = Math.max(1, Math.round(H / b));
    if (!PX.c || PX.c.width < Math.ceil(W / 2) || PX.c.height < Math.ceil(H / 2)) {
      PX.c = R.makeCanvas(Math.ceil(W / 2), Math.ceil(H / 2)); // made once per frame size; the blocks are at least 2 px, so half the frame is room enough
      PX.x = PX.c.getContext('2d');
    }
    PX.x.imageSmoothingEnabled = true;
    PX.x.clearRect(0, 0, w, h);
    PX.x.drawImage(src, 0, 0, src.width, src.height, 0, 0, w, h);
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.globalAlpha = alpha;
    ctx.drawImage(PX.c, 0, 0, w, h, 0, 0, W, H);
    ctx.restore();
  }
  function pixelate(ctx, B, env) {
    const o = env.opts || {},
      max = Math.max(4, o.block || 72),
      p = R.clamp(env.k),
      W = env.W,
      H = env.H,
      grow = v => Math.max(1, Math.round(Math.pow(max, R.clamp(v)))), // 1 → max px on a log scale: every step reads as a step
      A = p < 0.58 ? env.outgoing() : null; // the old world as it stands, before anything is drawn over it
    if (A) blocky(ctx, A, grow(p / 0.5), W, H, 1);
    const mix = R.smooth(R.clamp((p - 0.42) / 0.16)); // at the largest blocks the colours of one world turn into the other's
    if (mix > 0) blocky(ctx, B, grow((1 - p) / 0.5), W, H, mix);
    if (R.qa && R.qa.on) R.qa.revealed = mix >= 0.5 ? B : 'none';
  }
  /**
   * scan — a CRT line: a bright scan line sweeps the frame top to bottom; behind it the new world is already on the
   * tube, its first rows still crossed by scan lines that fade as the beam moves on. opts: { color: '#e8fff4', dir: 'down' | 'up' }.
   */
  function scan(ctx, B, env) {
    const o = env.opts || {},
      W = env.W,
      H = env.H,
      up = o.dir === 'up',
      k = R.clamp(env.k),
      y = R.lerp(-24, H + 24, k),
      edge = up ? H - y : y,
      col = o.color || '#e8fff4';
    R.reveal(
      ctx,
      B,
      env,
      m => {
        m.fillStyle = '#000';
        if (up) m.fillRect(0, edge, W, H - edge);
        else m.fillRect(0, 0, W, Math.max(0, edge));
      },
      {
        single: true,
        over: c => {
          c.save();
          // the tube warms up and cools down: at k = 0 and k = 1 nothing of the beam or its trail is on the frame, so the
          // change starts on the old world's own picture and ends on the new one's (a loop's wrap frame is frame 0)
          c.globalAlpha = R.clamp(Math.min(k, 1 - k) / 0.06);
          // the rows the beam has just drawn: scan lines that fade behind it
          const trail = 220,
            a0 = up ? edge : edge - trail,
            g = R.grad.linear(c, 0, edge, 0, up ? edge + trail : edge - trail, ['rgba(0,0,0,.34)', 'rgba(0,0,0,0)']);
          c.fillStyle = g;
          for (let yy = Math.max(0, Math.floor(a0 / 4) * 4); yy < Math.min(H, a0 + trail); yy += 4) c.fillRect(0, yy, W, 2);
          // the beam: a soft glow and a hot core, a little ahead of the reveal
          c.globalCompositeOperation = 'lighter';
          c.fillStyle = R.grad.linear(c, 0, edge - 46, 0, edge + 46, ['rgba(255,255,255,0)', R.rgba(col, 0.5), 'rgba(255,255,255,0)']);
          c.fillRect(0, edge - 46, W, 92);
          c.fillStyle = R.rgba(col, 0.9);
          c.fillRect(0, edge - 2, W, 4);
          c.restore();
        },
      },
    );
  }
  /** paper-tear — the engine's tear: the old world's sheet is torn away from the new one. */
  const tear = (ctx, B, env) => R.transitions.tear(ctx, B, env);
  const VIAS = { bloom, pixelate, scan, 'paper-tear': tear };
  const VIA_DUR = { bloom: 1.6, pixelate: 1.2, scan: 1.0, 'paper-tear': 1.1, tear: 1.1 };
  const VIA_ABOUT = {
    bloom: 'ink soaking through: the new world spreads from seeded blots with frayed edges and a darker tide line (opts: blots, rim)',
    pixelate: 'the old world resolves into blocks, the blocks turn into the new world, and shrink until it is sharp (opts: block)',
    'paper-tear': "the old world's sheet is torn away (the engine's tear; alias tear — opts: tilt, jag, rim, paper, shadow)",
    scan: 'a CRT line: a bright beam sweeps the frame and the new world is on the tube behind it (opts: color, dir up | down)',
  };
  // the world a style's mask is made of, when the via is not written: the world it ENTERS decides
  const DEFAULT_VIA = {
    watercolor: 'bloom',
    stainedglass: 'bloom',
    pixel: 'pixelate',
    retro: 'scan',
    neon: 'scan',
    dotmatrix: 'scan',
    thermal: 'scan',
    papercut: 'paper-tear',
    woodcut: 'paper-tear',
    origami: 'paper-tear',
    halftone: 'paper-tear',
    chalkboard: 'brush',
    blueprint: 'wipe',
    flat: 'iris',
    glossy: 'iris',
    isometric: 'isotiles',
    swiss: 'columns',
    glass: 'wipe',
    lineart: 'scan',
    riso: 'blinds',
  };
  const MOVING = new Set(['push', 'slide', 'match', 'morph']); // they move the pictures: only a cut has two pictures to move

  // ── compiling the worlds ────────────────────────────────────────────────
  const metaOf = () => root.__PAGE_META__ || R.meta || root.__VIDEO_META__ || {};
  const videoOf = () => R._video || {};
  /** The registry key of a style in a palette of its own: 'pixel', 'pixel@arctic', 'pixel@none', 'pixel@c1x2y3'. */
  function keyOf(style, palette) {
    if (palette == null) return style;
    const p = String(palette).trim();
    return style + '@' + (/^[\w-]+$/.test(p) ? p : 'c' + R.hashStr(p).toString(36));
  }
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
  const near = (x, names) => {
    const s = String(x).toLowerCase(),
      best = names.map(n => [n, lev(s, n.toLowerCase())]).sort((a, b) => a[1] - b[1])[0];
    return best && best[1] <= Math.max(1, Math.floor(best[0].length / 3)) ? ` — did you mean '${best[0]}'?` : '';
  };
  /** The via types there are: the world masks, then the engine's transitions (and morph's). */
  const viaTypes = () => Object.keys(VIAS).concat(['tear'], Object.keys(R.transitions || {}).filter(t => t !== 'tear'));
  /** A `via` (or `out`) as written → { type, duration, ease, opts } — throws a one-line problem. */
  function readVia(v, where, entering) {
    if (v == null) v = DEFAULT_VIA[entering] || 'dissolve';
    if (typeof v === 'string') v = { type: v };
    if (!plain(v)) throw new Error(`${where}: write the type of the change ('bloom') or { type: 'bloom', duration: 1.6 } — got ${quote(v)}`);
    const type = v.type == null ? DEFAULT_VIA[entering] || 'dissolve' : v.type;
    if (typeof type !== 'string' || !viaTypes().includes(type))
      throw new Error(`${where}: unknown type ${quote(type)}${near(type, viaTypes())} (a world arrives through ${viaTypes().join(', ')})`);
    const dur = v.duration == null ? (type === 'cut' ? 0 : VIA_DUR[type] || 0.9) : v.duration;
    if (!num(dur) || dur < 0 || (dur === 0 && type !== 'cut')) throw new Error(`${where}: duration must be seconds above 0 (or type: 'cut') — got ${quote(v.duration)}`);
    if (v.ease != null && !(typeof v.ease === 'function' || (R.ease && R.ease[v.ease])))
      throw new Error(`${where}: ease ${quote(v.ease)} is not an ease${near(v.ease, Object.keys(R.ease || {}))} (have: ${Object.keys(R.ease || {}).join(', ')})`);
    const opts = Object.assign({}, v);
    delete opts.duration;
    return { type: type === 'tear' ? 'paper-tear' : type, written: type, duration: type === 'cut' ? 0 : dur, ease: v.ease || 'ioCubic', opts };
  }
  /** One world as written (a video entry or a scene's `world`) → { style, palette, key, via, out } — throws. */
  function readWorld(w, where) {
    if (typeof w === 'string') w = { style: w };
    if (!plain(w)) throw new Error(`${where}: a world is a style's name ('pixel') or { style: 'pixel', palette, via, out } — got ${quote(w)}`);
    const ok = ['style', 'palette', 'via', 'out', 'from', 'to'],
      odd = Object.keys(w).filter(k => !ok.includes(k));
    if (odd.length) throw new Error(`${where}: unknown key ${quote(odd[0])}${near(odd[0], ok)} (a world takes ${ok.join(', ')})`);
    if (typeof w.style !== 'string' || !w.style) throw new Error(`${where}: style is required — the id of a style in styles/, e.g. style: 'pixel'`);
    if (THREE_D[w.style]) throw new Error(`${where}: style ${quote(w.style)} is a 3D stage (lit WebGL shots), and a world is a 2D style painted twice through a mask — choose a 2D style`);
    if (w.palette != null && typeof w.palette !== 'string') throw new Error(`${where}: palette is a //@palette value — a name from palettes.json, key=value pairs or 'none' — got ${quote(w.palette)}`);
    return { style: w.style, palette: w.palette == null ? null : String(w.palette).trim(), key: keyOf(w.style, w.palette), via: w.via, out: w.out };
  }
  /**
   * The plan: segments [{ a, b, key, style, via, out, where }] in global seconds, the changes [{ T, from, to, via, j, cut }]
   * between them, and per scene its entries [{ a, b, key } | { a, b, change }] in scene-local seconds. Pure: everything it
   * reads comes in `e` = { video, base, timeAt, SCENES, STARTS, DURS, DURATION, loop }. Throws the first problem it finds
   * (validate collects them all through compileAll).
   */
  function compile(e, problems) {
    const v = e.video || {},
      out = problems || [],
      fail = msg => {
        if (problems) out.push(msg);
        else throw new Error(msg);
      },
      segs = [],
      D = e.DURATION,
      n = e.SCENES;
    const at = (spec, where) => {
      try {
        const t = e.timeAt(spec);
        if (!num(t)) throw new Error(`cannot read the time ${quote(spec)}`);
        return t;
      } catch (err) {
        fail(`${where}: ${err.message}`);
        return null;
      }
    };
    if (v.worlds != null && !Array.isArray(v.worlds)) fail(`worlds: a list of worlds [{ from, to, style, palette, via }] — got ${quote(v.worlds)}`);
    const list = Array.isArray(v.worlds) ? v.worlds : [];
    const raw = [];
    list.forEach((w, k) => {
      const where = `worlds[${k}]`;
      let one;
      try {
        one = readWorld(w, where);
      } catch (err) {
        return fail(err.message);
      }
      const a = w.from == null ? 0 : at(w.from, `${where}.from`),
        b = w.to == null ? null : at(w.to, `${where}.to`);
      if (a == null || (w.to != null && b == null)) return;
      raw.push(Object.assign(one, { a, b, where, own: w.to != null }));
    });
    raw.sort((x, y) => x.a - y.a);
    raw.forEach((s, k) => {
      if (s.b == null) s.b = k + 1 < raw.length ? raw[k + 1].a : D;
      if (!(s.b > s.a + EPS)) fail(`${s.where}: it ends (${s.b.toFixed(2)} s) before it begins (${s.a.toFixed(2)} s) — \`to\` comes after \`from\``);
      else segs.push(s);
    });
    // a scene's own world: its whole length; neighbours in the same world are one stretch (no change between them)
    const scenes = Array.isArray(v.scenes) ? v.scenes : [];
    let run = null;
    for (let i = 0; i < n; i++) {
      const sc = scenes[i],
        w = sc && typeof sc === 'object' ? sc.world : null;
      if (w == null) {
        run = null;
        continue;
      }
      let one;
      try {
        one = readWorld(w, `scene ${i + 1}: world`);
        if (plain(w) && (w.from != null || w.to != null)) throw new Error(`scene ${i + 1}: world — a scene's world is the whole scene: leave out from / to (a world for part of the video goes in the video's worlds list)`);
      } catch (err) {
        fail(err.message);
        run = null;
        continue;
      }
      const a = e.STARTS[i],
        b = a + e.DURS[i];
      if (run && run.key === one.key && run.b >= a - EPS) {
        run.b = b;
        if (one.out != null) run.out = one.out;
        continue;
      }
      run = Object.assign(one, { a, b, where: `scene ${i + 1}: world` });
      segs.push(run);
    }
    segs.sort((x, y) => x.a - y.a);
    const bad = out.length;
    for (let k = 1; k < segs.length; k++)
      if (segs[k].a < segs[k - 1].b - EPS)
        fail(
          `${segs[k].where} (${segs[k].style}, from ${segs[k].a.toFixed(2)} s) starts while ${segs[k - 1].where} (${segs[k - 1].style}) still runs until ${segs[k - 1].b.toFixed(2)} s — worlds take turns: end the first one sooner (\`to\`) or start this one later`,
        );
    if (out.length > bad) return { segments: segs, timeline: [], changes: [], scenes: [] }; // overlapping worlds: no timeline to speak of
    // the timeline of keys, gaps filled with the video's own style
    const tl = [];
    let t = 0;
    for (const s of segs) {
      if (s.a > t + EPS) tl.push({ a: t, b: s.a, key: e.base, style: e.baseId, seg: null });
      tl.push({ a: Math.max(s.a, t), b: s.b, key: s.key, style: s.style, seg: s });
      t = Math.max(t, s.b);
    }
    if (t < D - EPS) tl.push({ a: t, b: D, key: e.base, style: e.baseId, seg: null });
    // the changes: wherever the key changes
    const changes = [];
    for (let k = 1; k < tl.length; k++) {
      const A = tl[k - 1],
        B = tl[k];
      if (A.key === B.key || B.a >= D - EPS) continue; // the same world on both sides, or a change at the very end (nothing follows it)
      const seg = B.seg || A.seg,
        T = B.a,
        spec = B.seg ? B.seg.via : A.seg.out != null ? A.seg.out : A.seg.via,
        where = B.seg ? `${B.seg.where}.via` : `${A.seg.where}.${A.seg.out != null ? 'out' : 'via'}`;
      let via;
      try {
        via = readVia(spec, where, B.style);
      } catch (err) {
        fail(err.message);
        continue;
      }
      let j = 0;
      while (j + 1 < n && e.STARTS[j + 1] <= T + EPS) j++;
      const cut = Math.abs(e.STARTS[j] - T) <= EPS,
        name = `the change into ${B.style}${B.key !== B.style ? ` (${B.key})` : ''} at ${T.toFixed(2)} s`;
      if (cut && j === 0) continue; // the video starts in that world: nothing to change from
      // the scene's own `transition` is the author's cut: it stays the cut into the new world unless the world writes its
      // own via too (then the two disagree about one cut, and the build says so)
      const sc = cut && Array.isArray(v.scenes) ? v.scenes[j] : null,
        own = sc && typeof sc === 'object' && plain(sc.transition) && typeof sc.transition.type === 'string' ? sc.transition.type : null;
      if (own && spec != null) {
        fail(`${where}: ${name} is the cut into scene ${j + 1}, and scene ${j + 1} writes its own transition (${quote(own)}) — one cut, one transition: drop the via (the scene's ${own} then changes the world) or the scene's transition`);
        continue;
      }
      if (own) {
        changes.push({ T, from: A.key, to: B.key, fromStyle: A.style, toStyle: B.style, via: { type: own, written: own, duration: 0, ease: 'ioCubic', opts: {} }, j, cut, seg, own: true });
        continue;
      }
      if (cut) {
        if (via.duration > e.DURS[j] + 1e-9)
          fail(
            `${where}: ${name} is the cut into scene ${j + 1}, and scene ${j + 1} lasts ${e.DURS[j].toFixed(2)} s — its ${via.type} takes ${via.duration} s and cannot fit${e.DURS[j] < 3.5 ? ` in this short beat` : ''}: shorten via.duration to ${Math.max(0.1, Math.floor(e.DURS[j] * 10 + 1e-6) / 10)} s or less, or move the change`,
          );
      } else {
        if (MOVING.has(via.type))
          fail(
            `${where}: ${name} happens inside scene ${j + 1}, and a ${via.type} moves two pictures — inside a scene there is one: put the change on a cut ('${j + 2 <= n ? j + 2 : j + 1}:0') or arrive through bloom, pixelate, paper-tear, scan, dissolve, wipe, iris or brush`,
          );
        const end = e.STARTS[j] + e.DURS[j];
        if (T + via.duration > end + 1e-9)
          fail(
            `${where}: ${name} runs ${via.duration} s (its ${via.type}) and scene ${j + 1} ends ${(end - T).toFixed(2)} s after it begins${e.DURS[j] < 3.5 ? ` (scene ${j + 1} is a short beat of ${e.DURS[j].toFixed(2)} s)` : ''} — start it earlier, ${end - T >= 0.1 ? `shorten via.duration to ${Math.floor((end - T) * 10 + 1e-6) / 10} s, ` : ''}or put it on the cut ('${j + 2 <= n ? j + 2 : j + 1}:0')`,
          );
      }
      changes.push({ T, from: A.key, to: B.key, fromStyle: A.style, toStyle: B.style, via, j, cut, seg });
    }
    // the loop's wrap: scene 1 is cut into from the last scene
    if (e.loop && n > 1 && tl.length > 1 && tl[0].key !== tl[tl.length - 1].key) {
      const A = tl[tl.length - 1],
        B = tl[0];
      try {
        const via = readVia(B.seg ? B.seg.via : A.seg.out != null ? A.seg.out : A.seg.via, B.seg ? `${B.seg.where}.via` : `${A.seg.where}.via`, B.style);
        if (via.duration > e.DURS[0] + 1e-9) fail(`the loop's wrap into scene 1 changes the world to ${B.style}, and scene 1 lasts ${e.DURS[0].toFixed(2)} s — its ${via.type} takes ${via.duration} s: shorten its duration`);
        changes.push({ T: 0, from: A.key, to: B.key, fromStyle: A.style, toStyle: B.style, via, j: 0, cut: true, wrap: true, seg: B.seg || A.seg });
      } catch (err) {
        fail(err.message);
      }
    }
    // per scene: what paints it from local 0 to its end (clamped there: the overrun of an outgoing scene is its last world)
    const per = [];
    for (let i = 0; i < n; i++) {
      const a0 = e.STARTS[i],
        b0 = a0 + e.DURS[i],
        ent = [];
      for (const p of tl) {
        if (p.b <= a0 + EPS || p.a >= b0 - EPS) continue;
        ent.push({ a: Math.max(p.a, a0) - a0, b: Math.min(p.b, b0) - a0, key: p.key });
      }
      for (const c of changes) {
        if (c.cut || c.via.duration <= 0 || c.T < a0 - EPS || c.T >= b0 - EPS) continue;
        const a = c.T - a0,
          b = Math.min(e.DURS[i], a + c.via.duration);
        // the blend lies over the start of the new world's entry: [a, b) is a change in flight
        ent.push({ a, b, change: c });
      }
      ent.sort((x, y) => (x.change ? 0 : 1) - (y.change ? 0 : 1) || x.a - y.a); // the changes first: they win over the entry under them
      per.push(ent);
    }
    return { segments: segs, timeline: tl, changes, scenes: per };
  }

  // ── the player side ─────────────────────────────────────────────────────
  let P = null, // the compiled plan of the video on the page (boot), or null: no worlds
    STY = null; // key → style module
  const BLEND = new Map(); // change → the object styleFor hands the engine (reused: only k and p change)
  const has = v => !!v && ((Array.isArray(v.worlds) && v.worlds.length > 0) || (Array.isArray(v.scenes) && v.scenes.some(s => s && typeof s === 'object' && s.world != null)));
  const envOf = (meta, video) => ({
    video,
    base: keyOf(meta.style, null),
    baseId: meta.style,
    timeAt: R.timeAt,
    SCENES: R.SCENES,
    STARTS: R.SCENE_STARTS,
    DURS: R.SCENE_DURS,
    DURATION: R.DURATION,
    loop: meta.loop === 'on',
  });
  const styleByKey = k => {
    const st = (R.styles || {})[k];
    if (!st) throw new Error(`worlds: the style ${quote(k)} is not in this build (have: ${Object.keys(R.styles || {}).join(', ')}) — build.py bundles every style a video's worlds name; rebuild the video`);
    return st;
  };
  function maskOf(via) {
    if (VIAS[via.type]) return VIAS[via.type];
    const fn = R.transitions[via.type];
    return (ctx, B, env, T) => fn(ctx, B, env, T);
  }
  /** What styleFor answers for scene i at `local`. */
  function lookup(i, local) {
    if (!P) return undefined;
    const ent = P.scenes[i];
    if (!ent || !ent.length) return undefined;
    const u = Math.min(Math.max(local, 0), R.SCENE_DURS[i] - 1e-6);
    for (const x of ent) {
      if (u < x.a || u >= x.b) continue;
      if (!x.change) return STY.get(x.key);
      const c = x.change;
      let b = BLEND.get(c);
      if (!b) BLEND.set(c, (b = { from: STY.get(c.from), to: STY.get(c.to), k: 0, p: 0, render: maskOf(c.via), opts: c.via.opts, seed: R.seedOf(R.seed, 'world', c.T), change: c }));
      b.p = (u - x.a) / Math.max(1e-6, c.via.duration);
      b.k = R.E(c.via.ease)(R.clamp(b.p));
      return b;
    }
    return STY.get(ent[ent.length - 1].key);
  }
  /** The world key that dominates global time T. */
  function at(T) {
    const base = keyOf(metaOf().style, null);
    if (!P) return base;
    const i = R.sceneAt(Math.min(Math.max(+T || 0, 0), R.DURATION)),
      w = lookup(i, T - R.SCENE_STARTS[i]);
    if (!w) return base;
    const st = w.from ? (w.k < 0.5 ? w.from : w.to) : w;
    return st.key || st.id;
  }
  /** Per scene: [{ world, from, to }] in scene-local seconds — a change in flight counts half to each side. */
  function spans() {
    const base = keyOf(metaOf().style, null),
      out = [];
    for (let i = 0; i < R.SCENES; i++) {
      const ent = P ? P.scenes[i] : [];
      const plainEnt = ent.filter(x => !x.change).map(x => ({ world: x.key, from: x.a, to: x.b }));
      for (const x of ent.filter(y => y.change)) {
        const mid = (x.a + x.b) / 2;
        for (const s of plainEnt) {
          if (s.world === x.change.from && s.to > x.a - EPS && s.to <= x.b + EPS) s.to = mid;
          if (s.world === x.change.to && s.from >= x.a - EPS && s.from < x.b + EPS) s.from = mid;
        }
      }
      out.push(plainEnt.length ? plainEnt : [{ world: base, from: 0, to: R.SCENE_DURS[i] }]);
    }
    return out;
  }

  const def = R.extend({
    id: 'worlds',
    order: 50,
    about:
      "living styles — `worlds: [{ from, to, style, palette, via }]` (global times) or a scene's `world: 'pixel'` hand stretches of the video to other styles; a change is a transition between universes: the same scene painted in both worlds through a mask (bloom, pixelate, paper-tear, scan or any transition), at a cut the cut itself; every style lookup answers per frame",
    keys: { video: ['worlds'], scene: ['world'] },
    boot(env) {
      P = null;
      STY = new Map();
      BLEND.clear();
      if (!has(env.video)) return;
      P = compile(envOf(env.meta, env.video));
      for (const s of P.timeline) if (!STY.has(s.key)) STY.set(s.key, styleByKey(s.key));
    },
    styleFor(i, local) {
      return P ? lookup(i, local) : undefined;
    },
    /** A change at a cut is the cut: its via replaces the style's own transition. */
    transition(i, tr) {
      if (!P) return;
      const c = P.changes.find(x => x.cut && x.j === i);
      if (!c || c.own) return; // no change here, or the scene's own transition is the change
      const v = c.via;
      if (VIAS[v.type]) return Object.assign({}, v.opts, { type: v.type, duration: v.duration, ease: v.ease, intro: tr.intro, render: VIAS[v.type], world: true });
      return Object.assign({}, v.opts, { type: v.type, duration: v.duration, ease: v.ease, intro: tr.intro, world: true });
    },
    /** Build time: every style a world names (and the palette it wears), for build.py to bundle. */
    styles(video, e) {
      if (!has(video)) return [];
      const meta = (e && e.meta) || metaOf(),
        plan = compile(envOf(meta, video), []),
        out = [];
      for (const s of plan.segments) out.push({ style: s.style, key: s.key, palette: s.palette, where: s.where });
      return out;
    },
    validate(video, e) {
      if (!has(video)) return [];
      const meta = (e && e.meta) || metaOf(),
        out = [],
        plan = compile(Object.assign(envOf(meta, video), { timeAt: (e && e.timeAt) || R.timeAt }), out);
      if (THREE_D[meta.style]) out.unshift(`worlds: the video's own style ${quote(meta.style)} is a 3D stage, and a world change paints a scene twice through a mask — living styles need a 2D //@style`);
      // the actor is each world's own character: every pose it takes must exist in every world it stands in
      const scenes = Array.isArray(video.scenes) ? video.scenes : [];
      scenes.forEach((sc, i) => {
        const a = sc && typeof sc === 'object' ? sc.actor : null;
        if (!a) return;
        const poses = typeof a.pose === 'string' ? [a.pose] : Array.isArray(a.pose) ? a.pose.map(p => p && p[1]) : ['idle'],
          keys = new Set((plan.scenes[i] || []).flatMap(x => (x.change ? [x.change.from, x.change.to] : [x.key])));
        for (const k of keys) {
          const st = (R.styles || {})[k];
          if (!st || !st.character) continue;
          const have = Object.keys(st.character.poses || {});
          for (const p of poses)
            if (typeof p === 'string' && have.length && !have.includes(p))
              out.push(`scene ${i + 1}: actor pose ${quote(p)} does not exist in the ${st.id} world (the actor is each world's own character; ${st.id} has: ${have.join(', ')}) — choose a pose every world of this scene has`);
        }
      });
      for (const s of plan.segments) if (R.styles && !R.styles[s.key] && !THREE_D[s.style]) out.push(`${s.where}: the style ${quote(s.key)} is not in this build — build.py bundles it; is styles/${s.style}.js there?`);
      return [...new Set(out)];
    },
    /** record.py's scene cache: what paints scene i, and the cut into it ('' without worlds). */
    fingerprint(i) {
      if (!P) return '';
      const ser = x => (x.change ? ['change', x.a, x.b, x.change.from, x.change.to, x.change.via] : [x.a, x.b, x.key]);
      return `|worlds:${JSON.stringify([(P.scenes[i] || []).map(ser), i ? (P.scenes[i - 1] || []).map(ser) : null, P.changes.filter(c => c.cut && c.j === i).map(c => [c.from, c.to, c.via])])}`;
    },
    catalog: [
      {
        title: 'World changes (`worlds: [{ from, to, style, palette, via }]`, a scene\'s `world:`; `via` — or `out`, back to the video\'s style — takes these and every transition type)',
        columns: ['via', 'default length', 'what it does'],
        rows: Object.keys(VIAS).map(k => [k, `${VIA_DUR[k]} s`, VIA_ABOUT[k]]),
      },
      {
        title: 'The mask a world arrives through when its `via` is not written (by the style it enters; any other: dissolve)',
        columns: ['style', 'via'],
        rows: Object.keys(DEFAULT_VIA)
          .sort()
          .map(k => [k, DEFAULT_VIA[k]]),
      },
    ],
  });
  def.compile = compile;
  def.keyOf = keyOf;
  def.readVia = readVia;
  def.at = at;
  def.plan = () => P;
  def.spans = spans;
  def.vias = VIAS;
  def.DEFAULT_VIA = DEFAULT_VIA;
  def.active = () => !!P;
  R.worlds = def;
})(typeof window !== 'undefined' ? window : globalThis);
