/* modules/foley.js — automatic foley listened off the picture, and spatial sound that follows it */
/**
 * FOLEY — `foley: 'auto'` (or `{ density, palette, gain }`) next to `scenes` scores the video's sound effects from what the
 * picture does, instead of the director's seeded accents:
 *
 *   blocks    an item that appears (a label, a figure, a flow step's number) — a tap, a figure a knock; a graph's bars knock
 *             higher bar by bar; a counter's digits tick as they change; a flow arrow swishes as it draws; at a high
 *             density a label that settles lands with a soft thump
 *   camera    a whip swishes across the stereo field with the world it carries and thumps where it lands; a shake thumps
 *   tracks    a track that appears or leaves taps; one that stops dead (or turns back) at speed knocks; while it moves, a
 *             breath of air follows it — its level the track's speed, its pan the track's x, both continuous
 *   cuts      a cut swishes, a world change swishes through its mask — unless a sound is already there
 *
 * HOW IT LISTENS. Once the player is ready (the first bounce, or the first time the live player makes sound) the module
 * reads the picture as data: Reel.marks(i, { at }) — what scene i reports to the layout QA, every 1/48 s — the camera
 * (Reel.camera.at), the tracks (Reel.tracks.state), the cuts (Reel.internals.transitionFor) and the world changes
 * (Reel.worlds.plan). Every appearance is then found to the millisecond by bisection on the same functions, so a sound
 * starts within a few ms of the frame that shows its cause. All of it is a pure function of the build: the same picture
 * gives the same events, the same Reel.synth buffers, the same samples.
 *
 * WHAT IT NEVER DOES. It does not double a sound: a foley sound within 0.1 s of a sound the video already makes — its own
 * `sfx`, a `sound` cue, a track's sfx, the style's cut and title sounds, a moving cut's whoosh — is left out (dedup). It
 * does not sound what is there from a scene's first frame (a present block is silent, like a present title).
 *
 * SOUNDS. Synthesised with Reel.synth (clicks, taps, knocks, swishes, thumps, air), in a material palette: soft paper glass
 * wood digital — by default the one of the style that paints the moment (flat soft, papercut paper, pixel digital, …; a
 * living-styles video changes material with its world). A hit's level scales with the size of what appeared and the speed
 * of what moved. Foley plays on the fx bus: `reely render --stems` has it in the fx stem, and `reely analyze` sees it there.
 *
 *   foley: 'auto'                                       density 0.6, the style's palette, gain 1
 *   foley: { density: 0.8, palette: 'paper', gain: 1.2 }   density 0…1 (how much of what happens is heard: 0.3 only the
 *                                                       big moves, 1 every label landing), palette, gain 0…4 (on all of it)
 *
 * SPATIAL — every foley sound is panned where its cause is on screen (x through the camera → pan, constant-power) and
 * placed at its distance (a track's depth, the camera's zoom: level, and a low-pass for what is far). A moving source pans
 * as it moves: the pan is an automation along its path, not one value per sound. The video's own sfx take the pan of the
 * visual event nearest them (within 0.15 s) unless they write `pan`, or a `source`: a track id (`source: 'moon'` follows
 * it) or `{ x, y, depth }` in frame px. A `sound` cue or bed takes `source` too. The voice stays centred. Spatial is on
 * with foley (or `mix: { spatial: true }`, or any `source`); `mix: { spatial: false }` turns it off. A video with neither
 * foley nor spatial sounds exactly as before, sample for sample.
 *
 * API   Reel.foley.read(spec) · .panOf(x) · .distance(depth, zoom) · .project(cam, depth, x, y) · .extract(timeline, cfg)
 *       · .thin(events, density) · .dedup(events, existing, window) · .voice(palette, kind, dur, seed) — pure, for the
 *       tests; .listen() → the timeline the player shows; .compose(session) → { events, recipes, spatial } for audio.js;
 *       .last → what the last compose heard and placed.
 */
(function (root) {
  'use strict';
  const R = root.Reel;
  const PALETTES = ['soft', 'paper', 'glass', 'wood', 'digital'],
    KINDS = ['tap', 'knock', 'tick', 'swish', 'thump', 'air'],
    KEYS = ['density', 'palette', 'gain'],
    DEFAULT = { density: 0.6, palette: null, gain: 1 },
    SCAN = 48, // samples of the picture per second (twice the frame rate); every onset is then bisected to the ms
    DEDUP = 0.1, // seconds: a foley sound this close to a sound the video already makes is left out
    NEAR = 0.15, // seconds: an sfx without a pan or source takes the pan of the visual event this close to it
    WIDTH = 0.8, // the pan of a source at the frame's edge (never hard left / right: a phone speaker is narrow)
    W = R.W,
    H = R.H,
    // the material each style's world sounds of (any other: soft)
    STYLE_PALETTE = {
      flat: 'soft', noir: 'soft', realistic: 'soft', three3d: 'soft', glossy: 'glass', stainedglass: 'glass', space: 'glass',
      neon: 'digital', dotmatrix: 'digital', pixel: 'digital', retro: 'digital', papercut: 'paper', origami: 'paper',
      watercolor: 'paper', halftone: 'paper', blueprint: 'paper', chalkboard: 'wood', woodcut: 'wood',
      isometric: 'wood', swiss: 'paper', glass: 'glass', lineart: 'paper', riso: 'paper',
    },
    // how much of what happens is heard: an event is kept when its priority is at least 1 − density
    PRIORITY = { whip: 1, world: 0.95, cut: 0.95, shake: 0.9, 'track-hit': 0.9, block: 0.85, bar: 0.8, figure: 0.75, arrow: 0.65, 'track-start': 0.7,
      'track-stop': 0.55, 'track-move': 0.5, item: 0.5, 'whip-land': 0.45, tick: 0.42, label: 0.3, land: 0.15 },
    // seconds a label is reported after the picture it belongs to starts (blocks.js: a graph's labels pop at times[i] + 0.1,
    // after their bar; a flow step's number at times[i] + 0.1, after its node)
    LEAD = { graph: 0.1, flow: 0.1 },
    // the level of each kind of sound before size, speed and distance (linear, on the fx bus)
    LEVEL = { tap: 0.32, knock: 0.42, tick: 0.16, swish: 0.3, thump: 0.42, air: 0.2 },
    num = v => typeof v === 'number' && isFinite(v),
    clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v),
    isObj = v => v && typeof v === 'object' && !Array.isArray(v),
    quote = v => (typeof v === 'string' ? `'${v}'` : JSON.stringify(v));

  // ══════════════════════════ the spec ══════════════════════════════════════
  /**
   * `foley` → { cfg: { density, palette, gain } | null (off), problems }. 'auto' and true are the defaults; false / null off.
   */
  function read(spec, where = 'foley') {
    const out = { cfg: null, problems: [] },
      bad = p => out.problems.push(`${where}${p}`);
    if (spec == null || spec === false) return out;
    if (spec === 'auto' || spec === true) {
      out.cfg = Object.assign({}, DEFAULT);
      return out;
    }
    if (!isObj(spec)) {
      bad(`: 'auto' or { density: 0.6, palette: 'paper', gain: 1 } — got ${quote(spec)}`);
      return out;
    }
    const cfg = Object.assign({}, DEFAULT);
    for (const k of Object.keys(spec)) {
      if (!KEYS.includes(k)) {
        const n = R.synth && R.synth.near ? R.synth.near(k, KEYS) : null;
        bad(`: no key '${k}' — ${n ? `did you mean '${n[0]}'? (` : ''}foley takes ${KEYS.join(', ')}${n ? ')' : ''}`);
      }
    }
    if (spec.density != null) {
      if (!(num(spec.density) && spec.density >= 0 && spec.density <= 1)) bad(`.density: 0…1 — how much of what happens is heard (0.3 the big moves only, 0.6 the default, 1 every label) — got ${quote(spec.density)}`);
      else cfg.density = spec.density;
    }
    if (spec.palette != null) {
      if (!PALETTES.includes(spec.palette)) {
        const n = R.synth && R.synth.near ? R.synth.near(spec.palette, PALETTES) : null;
        bad(`.palette: no palette ${quote(spec.palette)} — ${n ? `did you mean '${n[0]}'? (` : ''}use one of ${PALETTES.join(' ')}, or leave it out for the style's own${n ? ')' : ''}`);
      } else cfg.palette = spec.palette;
    }
    if (spec.gain != null) {
      if (!(num(spec.gain) && spec.gain >= 0 && spec.gain <= 4)) bad(`.gain: a linear level 0–4 on every foley sound (1 = as made) — got ${quote(spec.gain)}`);
      else cfg.gain = spec.gain;
    }
    if (!out.problems.length) out.cfg = cfg;
    return out;
  }
  /** Is spatial sound on for this video? mix.spatial wins; otherwise foley, or any `source`, turns it on. */
  function spatialOn(video, cfg) {
    const m = (video && isObj(video.mix) && video.mix.spatial) || null;
    if (video && isObj(video.mix) && video.mix.spatial === false) return false;
    return m === true || !!cfg || sources(video).length > 0;
  }
  /** Every `source` the video writes: [{ where, source }] (sfx entries, sound cues and beds, a scene's sound). */
  function sources(video) {
    const out = [];
    if (!isObj(video)) return out;
    (Array.isArray(video.sfx) ? video.sfx : []).forEach((e, n) => isObj(e) && e.source != null && out.push({ where: `sfx[${n}].source`, source: e.source }));
    const level = (snd, where) => {
      if (!isObj(snd)) return;
      for (const k of ['beds', 'cues']) (Array.isArray(snd[k]) ? snd[k] : []).forEach((e, n) => isObj(e) && e.source != null && out.push({ where: `${where}.${k}[${n}].source`, source: e.source, bus: e.bus }));
    };
    level(video.sound, 'sound');
    (Array.isArray(video.scenes) ? video.scenes : []).forEach((sc, i) => isObj(sc) && level(sc.sound, `scene ${i + 1} sound`));
    return out;
  }
  /** One `source` value → a problem line or ''. ids: the video's track ids. */
  function checkSource(s, where, ids) {
    if (typeof s === 'string') {
      if (ids.includes(s)) return '';
      const n = R.synth && R.synth.near ? R.synth.near(s, ids) : null;
      return `${where}: no track ${quote(s)} — ${ids.length ? `${n ? `did you mean '${n[0]}'? (` : ''}the tracks: ${ids.join(', ')}${n ? ')' : ''}` : 'this video has no tracks'} — or a point { x: 540, y: 900, depth: 1 } in frame px`;
    }
    if (!isObj(s)) return `${where}: a track id ('moon') or a point { x, y, depth } in frame px — got ${quote(s)}`;
    for (const k of Object.keys(s)) if (!['x', 'y', 'depth'].includes(k)) return `${where}: a point takes x, y and depth — no key '${k}'`;
    if (!(num(s.x) && s.x >= 0 && s.x <= W)) return `${where}.x: frame px 0–${W} (the left edge is 0, the centre 540) — got ${quote(s.x)}`;
    if (s.y != null && !(num(s.y) && s.y >= 0 && s.y <= H)) return `${where}.y: frame px 0–${H} — got ${quote(s.y)}`;
    if (s.depth != null && !(num(s.depth) && s.depth >= 0 && s.depth <= 3)) return `${where}.depth: 0 (infinity) … 1 (the content) … 3 (at the lens) — got ${quote(s.depth)}`;
    return '';
  }

  // ══════════════════════════ space: the pan law and distance ═══════════════
  /** Screen x (frame px) → stereo pan −WIDTH…WIDTH, linear in x; the panner itself is constant-power (Web Audio's law). */
  const panOf = x => clamp(((num(x) ? x : W / 2) - W / 2) / (W / 2), -1, 1) * WIDTH;
  /**
   * How far a source is: its depth (0 infinity … 1 the content … 3 at the lens) and the camera's zoom (the content comes
   * closer as the camera pushes in) → { gain (linear), lowpass (Hz, 0 = none) }. The content at rest is { 1, 0 }.
   */
  function distance(depth, zoom) {
    const d = num(depth) ? clamp(depth, 0, 3) : 1,
      z = num(zoom) && zoom > 0 ? zoom : 1;
    let db = d < 1 ? -9 * (1 - d) : 1.5 * Math.min(2, d - 1);
    db += clamp(3 * Math.log2(Math.pow(z, d)), -4, 4);
    return { gain: Math.pow(10, db / 20), lowpass: d < 1 ? Math.round(16000 * Math.pow(2, -3.3 * (1 - d))) : 0 };
  }
  /** A point of the world at `depth` → where the camera state `cam` ({ x, y, zoom, rot, sx, sy, sr }) puts it on the frame. */
  function project(cam, depth, x, y) {
    if (!cam) return [x, y];
    const d = num(depth) ? depth : 1,
      z = Math.pow(cam.zoom || 1, d),
      th = ((cam.rot || 0) + (cam.sr || 0)) * (Math.PI / 180),
      co = Math.cos(th) * z,
      si = Math.sin(th) * z,
      X = W / 2 + d * ((num(cam.x) ? cam.x : W / 2) - W / 2),
      Y = H / 2 + d * ((num(cam.y) ? cam.y : H / 2) - H / 2);
    return [W / 2 + (cam.sx || 0) + co * (x - X) - si * (y - Y), H / 2 + (cam.sy || 0) + si * (x - X) + co * (y - Y)];
  }

  // ══════════════════════════ extraction: the picture → events ══════════════
  /** The identity of each mark in one sample: 'block|kind|text' (or the figure's place), with #n for repeats. */
  function keysOf(items) {
    const seen = new Map(),
      out = [];
    for (const m of items) {
      const base = `${m.block || 'draw'}|${m.kind}|${m.kind === 'text' ? m.text : Math.round((m.x + m.w / 2) / 40) + ',' + Math.round((m.y + m.h / 2) / 40)}`,
        n = seen.get(base) || 0;
      seen.set(base, n + 1);
      out.push(n ? `${base}#${n}` : base);
    }
    return out;
  }
  const numeric = s => typeof s === 'string' && /\d/.test(s) && /^[^a-z]*$/i.test(s.replace(/[−\-+.,%°×$€£ ]/g, ''));
  /** The sampled value of a series [[T, v], …] at T (linear between samples, held outside). */
  function interp(series, T) {
    if (!series.length) return 0;
    if (T <= series[0][0]) return series[0][1];
    let a = 0,
      b = series.length - 1;
    if (T >= series[b][0]) return series[b][1];
    while (b - a > 1) {
      const m = (a + b) >> 1;
      if (series[m][0] <= T) a = m;
      else b = m;
    }
    const [t0, v0] = series[a],
      [t1, v1] = series[b];
    return t1 > t0 ? v0 + ((v1 - v0) * (T - t0)) / (t1 - t0) : v1;
  }
  /**
   * The picture as data → foley events [{ t, kind, what, x, depth, gain, pitch, dur?, path?, level?, priority, scene }].
   * `tl` = {
   *   scenes: [{ i, start, dur, samples: [{ t (scene-local), items: [{ kind, block, text, x, y, w, h, settled }] }] }],
   *   camera: [{ T, i, x, y, zoom, rot, sx, sy, sr, shake }] (null: no camera),
   *   tracks: [{ id, depth, layer, samples: [{ T, x, y, scale, visible }] }],
   *   cuts: [{ T, i, type, duration }], worlds: [{ T, duration, cut }],
   *   refine: { mark(i, test(items) → bool, a, b) → t, camera(test(state) → bool, a, b) → T } (optional: the exact onset
   *           between two samples; without it the later sample's time) }
   * Pure: the same timeline gives the same events (the browser's listen() makes the timeline).
   */
  function extract(tl, cfg) {
    const out = [],
      ref = tl.refine || {},
      cam = tl.camera || null,
      camAt = T => (cam && cam.length ? nearestCam(cam, T) : null),
      push = e => out.push(Object.assign({ depth: 1, gain: 1, pitch: 1, scene: null }, e, { priority: PRIORITY[e.what] })),
      sizeGain = (w, h) => 0.6 + 0.4 * clamp(Math.sqrt(Math.max(0, w * h)) / 300, 0.5, 1.6);
    // ── blocks: what appears in each scene's marks ──
    for (const sc of tl.scenes || []) {
      const S = sc.samples || [];
      let prev = null;
      const cols = new Map(), // block → the x columns of a graph heard so far (each bar knocks higher than the last)
        plates = new Map(); // block → the flow steps heard so far (every step after the first draws an arrow first)
      for (let j = 0; j < S.length; j++) {
        const items = S[j].items.filter(m => m.kind === 'text' || m.kind === 'figure'),
          keys = keysOf(items),
          now = new Map(keys.map((k, n) => [k, items[n]]));
        if (prev) {
          const gone = [...prev.keys()].filter(k => !now.has(k)),
            a = S[j - 1].t,
            b = S[j].t;
          for (const [k, m] of now) {
            const was = prev.get(k),
              blk = m.block || 'draw';
            if (was) {
              // a label that settles (its pop is over): a landing
              if (m.kind === 'text' && m.settled && !was.settled) {
                const t = ref.mark ? ref.mark(sc.i, its => { const n = keysOf(its).indexOf(k); return n >= 0 && !!its[n].settled; }, a, b) : b;
                push({ t: sc.start + t, kind: 'thump', what: 'land', scene: sc.i, block: blk, local: t, ...center(m, camAt(sc.start + t)), gain: 0.5 * sizeGain(m.w, m.h) });
              }
              continue;
            }
            let t = ref.mark ? ref.mark(sc.i, its => keysOf(its).includes(k), a, b) : b;
            // a counter's number that replaces another: a tick, exactly when the digits change
            if (blk === 'counter' && m.kind === 'text' && numeric(m.text) && gone.some(g => g.startsWith('counter|text|') && numeric(g.split('|')[2]))) {
              push({ t: sc.start + t, kind: 'tick', what: 'tick', scene: sc.i, block: blk, local: t, ...center(m, camAt(sc.start + t)), gain: 0.8 });
              continue;
            }
                // a figure is drawn as soon as it is reported (blocks.js figure(): k > 0) — unless it is reported for the whole
            // block from the moment the block starts to draw (a flow's plain node, a graph's plot): the pixels of its box say
            // when it really starts (null: they never change — nothing to hear)
            if (m.kind === 'figure' && ref.onset) {
              const o = ref.onset(sc.i, m, t);
              if (o == null) continue;
              t = o;
            }
            // what a label is reported after: a graph's bar starts 0.1 s before its label, a flow's node 0.1 s before its
            // number (blocks.js graph / flow: the label pops at times[i] + 0.1)
            const lead = m.kind === 'text' && (blk === 'graph' || (blk === 'flow' && m.plate)) ? LEAD[blk] : 0;
            t = Math.max(0, t - lead);
            const T = sc.start + t,
              c = center(m, camAt(T));
            if (blk === 'graph' && m.kind === 'text') {
              // a graph column's first label: its bar (or point) grows — a knock, higher with every bar to the right
              const col = Math.round((m.x + m.w / 2) / 30),
                seen = cols.get(blk) || new Set();
              cols.set(blk, seen);
              if (!seen.has(col)) {
                seen.add(col);
                push({ t: T, kind: 'knock', what: 'bar', scene: sc.i, block: blk, local: t, ...c, gain: sizeGain(m.w * 2, m.h * 4), pitch: Math.pow(2, (2 * (seen.size - 1)) / 12) });
                continue;
              }
            }
            if (blk === 'flow' && m.kind === 'text' && m.plate) {
              // a flow step after the first: its arrow drew in from the step above (blocks.js flow: the arrow starts 0.35 s
              // before its node) — a swish that ends as the node lands
              const n = plates.get(blk) || 0;
              plates.set(blk, n + 1);
              if (n > 0) push({ t: Math.max(sc.start, T - 0.35), kind: 'swish', what: 'arrow', scene: sc.i, block: blk, local: t - 0.35, ...c, dur: 0.4, gain: 0.55 });
            }
            push({ t: T, kind: m.kind === 'figure' ? 'knock' : 'tap', what: m.kind === 'figure' ? 'figure' : m.plate ? 'item' : 'label', scene: sc.i, block: blk, local: t, ...c, gain: sizeGain(m.w, m.h) });
          }
        }
        prev = now;
      }
    }
    // the first sound of each block in a scene is its entrance — the earliest of its events once every onset is refined (the
    // order the marks were reported in is not the order the eye sees them): a knock
    const firsts = new Map();
    for (const e of out) if (e.block && e.what !== 'land' && e.what !== 'arrow' && e.what !== 'tick') {
      const k = e.scene + '|' + e.block,
        f = firsts.get(k);
      if (!f || e.t < f.t) firsts.set(k, e);
    }
    for (const e of firsts.values()) {
      e.what = 'block';
      e.priority = PRIORITY.block;
      if (e.kind === 'tap') e.kind = 'knock';
    }
    // ── the camera: whips (fast travel of the content), the landing, shakes ──
    if (cam && cam.length > 2) {
      const pos = cam.map(s => project(s, 1, W / 2, 935)),
        speed = cam.map((s, n) => (n && cam[n - 1].i === s.i ? Math.hypot(pos[n][0] - pos[n - 1][0], pos[n][1] - pos[n - 1][1]) / (s.T - cam[n - 1].T) : 0));
      for (let n = 1; n < cam.length; n++) {
        if (!(speed[n] > 1200 && speed[n - 1] <= 1200)) continue;
        let e = n,
          peak = 0;
        while (e < cam.length && speed[e] > 150 && cam[e].i === cam[n].i) peak = Math.max(peak, speed[e++]);
        const a = cam[n - 1].T,
          T0 = ref.camera ? ref.camera((s, sp) => sp > 150, Math.max(cam[0].T, a - 0.25), cam[n].T) : a,
          T1 = cam[Math.min(e, cam.length - 1)].T,
          path = [];
        for (let k = Math.max(0, n - 6); k <= Math.min(cam.length - 1, e + 2); k++) path.push([cam[k].T, panOf(pos[k][0])]);
        const v = clamp(peak / 4000, 0.4, 1.3);
        push({ t: T0, kind: 'swish', what: 'whip', scene: cam[n].i, x: pos[n][0], path, dur: Math.min(2, T1 - T0 + 0.15), gain: v, speed: peak });
        push({ t: T1, kind: 'thump', what: 'whip-land', scene: cam[n].i, x: pos[Math.min(e, cam.length - 1)][0], gain: 0.5 * v });
        n = e;
      }
      for (let n = 1; n < cam.length; n++) {
        const s = cam[n].shake || 0;
        if (s > 0.05 && (cam[n - 1].shake || 0) < s * 0.6) {
          const T = ref.camera ? ref.camera(st => (st.shake || 0) > 0.02, cam[n - 1].T, cam[n].T) : cam[n].T;
          push({ t: T, kind: 'thump', what: 'shake', scene: cam[n].i, x: W / 2, gain: 0.5 + 0.7 * clamp(s) });
        }
      }
    }
    // ── tracks: appear, leave, hit, and the air of their travel ──
    for (const tr of tl.tracks || []) {
      const S = tr.samples || [];
      if (S.length < 2) continue;
      const depth = tr.layer === 'hud' ? 1 : num(tr.depth) ? tr.depth : 1,
        scr = S.map(s => (tr.layer === 'hud' ? [s.x, s.y] : project(camAt(s.T), depth, s.x, s.y))),
        vel = S.map((s, n) => (n ? [(scr[n][0] - scr[n - 1][0]) / (s.T - S[n - 1].T), (scr[n][1] - scr[n - 1][1]) / (s.T - S[n - 1].T)] : [0, 0])),
        sp = vel.map(v => Math.hypot(v[0], v[1])),
        size = num(tr.size) ? tr.size : 180;
      for (let n = 1; n < S.length; n++) {
        if (S[n].visible && !S[n - 1].visible) push({ t: S[n - 1].T + (ref.track ? ref.track(tr.id, st => st.visible, S[n - 1].T, S[n].T) - S[n - 1].T : S[n].T - S[n - 1].T), kind: 'tap', what: 'track-start', track: tr.id, x: scr[n][0], depth, gain: sizeGain(size, size) });
        if (!S[n].visible && S[n - 1].visible && n < S.length - 1) push({ t: S[n].T, kind: 'tap', what: 'track-stop', track: tr.id, x: scr[n - 1][0], depth, gain: 0.6 * sizeGain(size, size) });
        // a hit: fast, then (within two samples) stopped or turned back
        if (n >= 2 && S[n].visible && sp[n - 1] > 500) {
          const dot = vel[n][0] * vel[n - 1][0] + vel[n][1] * vel[n - 1][1];
          if (sp[n] < 0.25 * sp[n - 1] || dot < 0) push({ t: S[n - 1].T, kind: 'knock', what: 'track-hit', track: tr.id, x: scr[n - 1][0], depth, gain: sizeGain(size, size) * clamp(sp[n - 1] / 1500, 0.4, 1.3), speed: sp[n - 1] });
        }
      }
      // the air of its travel: one sound per run of movement (≥ 0.3 s at ≥ 60 px/s), its level and pan automated
      for (let n = 1; n < S.length; n++) {
        if (!(S[n].visible && sp[n] >= 60)) continue;
        let e = n;
        while (e + 1 < S.length && S[e + 1].visible && sp[e + 1] >= 30) e++;
        if (S[e].T - S[n - 1].T >= 0.3) {
          const path = [],
            level = [];
          let top = 0;
          for (let k = n - 1; k <= e; k++) top = Math.max(top, sp[k]);
          for (let k = n - 1; k <= e; k++) {
            path.push([S[k].T, panOf(scr[k][0])]);
            level.push([S[k].T, clamp(sp[k] / Math.max(top, 1)) * clamp(top / 900, 0.35, 1.2)]);
          }
          push({ t: S[n - 1].T, kind: 'air', what: 'track-move', track: tr.id, x: scr[n][0], depth, dur: S[e].T - S[n - 1].T, path, level, gain: 1, speed: top });
        }
        n = e;
      }
    }
    // ── cuts and world changes ──
    for (const c of tl.cuts || []) if (c.type !== 'cut') push({ t: c.T, kind: 'swish', what: 'cut', scene: c.i, x: W / 2, dur: clamp(c.duration || 0.5, 0.25, 1.2), gain: 0.7 });
    for (const w of tl.worlds || []) if (!w.cut) push({ t: w.T, kind: 'swish', what: 'world', scene: w.i, x: W / 2, dur: clamp(w.duration || 1, 0.3, 2), gain: 0.8 });
    return out.sort((a, b) => a.t - b.t || a.priority - b.priority);
  }
  /** The camera sample nearest T. */
  function nearestCam(cam, T) {
    let a = 0,
      b = cam.length - 1;
    while (b - a > 1) {
      const m = (a + b) >> 1;
      if (cam[m].T <= T) a = m;
      else b = m;
    }
    return Math.abs(cam[b].T - T) < Math.abs(cam[a].T - T) ? cam[b] : cam[a];
  }
  /** Where a mark's centre is on the frame, through the camera: { x, y } (and its size). */
  function center(m, cam) {
    const [x, y] = project(cam, 1, m.x + m.w / 2, m.y + m.h / 2);
    return { x, y, w: m.w, h: m.h };
  }
  /**
   * Keep what the density asks for: an event whose priority is at least 1 − density; no two sounds of one source within
   * 70 ms (the first and louder wins: a flam is not two sounds), a counter ticking no faster than the density allows.
   */
  function thin(events, density) {
    const d = num(density) ? clamp(density) : DEFAULT.density,
      floor = 1 - d - 1e-9,
      gap = 0.25 + (0.06 - 0.25) * d, // seconds between ticks: 4 a second at density 0, ~16 at 1
      last = new Map(),
      out = [];
    for (const e of events) {
      if (!(e.priority >= floor)) continue;
      const src = e.track ? 'track:' + e.track : e.block ? `${e.scene}|${e.block}` : e.what,
        k = src + (e.what === 'tick' ? '|tick' : e.kind === 'air' || e.kind === 'swish' ? '|' + e.kind : ''), // a swish and a tap at once are two gestures
        p = last.get(k);
      if (p && e.t - p.t < (e.what === 'tick' ? gap : 0.07) && e.kind !== 'air') continue;
      last.set(k, e);
      out.push(e);
    }
    return out;
  }
  /**
   * Leave out every foley event that would double a sound the video already makes: one whose onset lies within `window`
   * seconds of an existing one-shot ([{ t }] — effects, cues; not the music, not beds). Continuous sounds (air) are kept.
   */
  function dedup(events, existing, window) {
    const w = num(window) ? window : DEDUP,
      ts = existing.map(e => e.t).filter(num).sort((a, b) => a - b);
    return events.filter(e => {
      if (e.kind === 'air') return true;
      let a = 0,
        b = ts.length;
      while (a < b) {
        const m = (a + b) >> 1;
        if (ts[m] < e.t - w) a = m + 1;
        else b = m;
      }
      return !(a < ts.length && ts[a] <= e.t + w);
    });
  }

  // ══════════════════════════ the sounds (Reel.synth: bit-exact) ═════════════
  const SR = 48000;
  /** A decaying envelope as points: a fast attack, then about three time constants of decay over `dur`. */
  const hit = (dur, attack = 0.002) => [[0, 0], [attack, 1], [attack + dur * 0.12, 0.55], [attack + dur * 0.35, 0.2], [dur, 0]];
  const swell = dur => [[0, 0], [dur * 0.45, 1], [dur * 0.62, 0.8], [dur, 0]];
  const S_ = () => R.synth;
  function burst(color, filter, dur, seed, env) {
    return S_().noise({ color, dur, seed, filter, env: env === undefined ? hit(dur) : env, gain: 0.9 }); // false: flat (the air)
  }
  function ping(f, partials, dur, attack) {
    return S_().additive({ f, dur, partials, env: [[0, 0], [attack || 0.0015, 1], [dur - 0.004, 1], [dur, 0]], gain: 0.9, seed: 3 });
  }
  const rings = (ratios, decays, amps) => ratios.map((r, k) => ({ ratio: r, amp: amps ? amps[k] : 1 / (k + 1), decay: decays[k], phase: 0 }));
  /**
   * One foley sound: palette × kind (× its length for a swish and the air) → a mono buffer normalised to −3 dBFS peak.
   * Pure: the same arguments give the same samples.
   */
  function voice(palette, kind, dur, seed, fast) {
    const Y = S_(),
      s = seed == null ? 1 : seed,
      d = num(dur) && dur > 0 ? dur : 0.4;
    let b;
    // a swish swells to its middle (an arrow drawing, a mask crossing); a fast one (a whip, landing in an outQuint) strikes at once
    const top = fast ? 0.15 : 0.5,
      sweep = (lo, hi, end) => [[0, lo], [d * top, hi], [d, end || lo * 1.4]],
      sw = fast ? [[0, 0], [0.012, 1], [d * 0.35, 0.55], [d, 0]] : swell(d);
    switch (palette + ':' + kind) {
      // soft — felt and cloth: rounded, low, close
      case 'soft:tap': b = Y.mix(burst('pink', { type: 'lowpass', f: 1800 }, 0.05, s), Y.gain(ping(520, rings([1, 2.01], [0.04, 0.02]), 0.09), 0.5)); break;
      case 'soft:knock': b = Y.mix(Y.sub({ f: 110, dur: 0.16, harmonics: 0.3, env: hit(0.16, 0.003), gain: 0.9 }), burst('pink', { type: 'lowpass', f: 900 }, 0.06, s)); break;
      case 'soft:tick': b = burst('white', { type: 'highpass', f: 5000 }, 0.012, s); break;
      case 'soft:swish': b = burst('pink', { type: 'bandpass', f: sweep(500, 2200, 700), q: 0.9 }, d, s, sw); break;
      case 'soft:thump': b = Y.mix(Y.sub({ f: 65, dur: 0.22, harmonics: 0.35, env: hit(0.22, 0.004), gain: 0.9 }), Y.gain(burst('brown', { type: 'lowpass', f: 300 }, 0.08, s), 0.6)); break;
      case 'soft:air': b = burst('pink', { type: 'bandpass', f: 900, q: 0.6 }, d, s, false); break;
      // paper — dry, crisp, crinkly
      case 'paper:tap': b = Y.mix(burst('white', { type: 'bandpass', f: 2800, q: 1.4 }, 0.035, s), { buffer: Y.gain(burst('white', { type: 'bandpass', f: 4200, q: 1.8 }, 0.02, s + 1), 0.5), at: 0.012 }); break;
      case 'paper:knock': b = Y.mix(burst('brown', { type: 'lowpass', f: 1200 }, 0.07, s), Y.gain(burst('white', { type: 'bandpass', f: 600, q: 1.2 }, 0.05, s + 1), 0.7)); break;
      case 'paper:tick': b = burst('white', { type: 'bandpass', f: 4200, q: 2 }, 0.01, s); break;
      case 'paper:swish': b = burst('white', { type: 'highpass', f: sweep(1500, 4000, 2000) }, d, s, sw); break;
      case 'paper:thump': b = Y.mix(burst('brown', { type: 'lowpass', f: 400 }, 0.1, s), Y.gain(Y.sub({ f: 90, dur: 0.1, harmonics: 0.2, env: hit(0.1, 0.003), gain: 0.9 }), 0.6)); break;
      case 'paper:air': b = burst('pink', { type: 'highpass', f: 1800 }, d, s, false); break;
      // glass — inharmonic rings
      case 'glass:tap': b = ping(1760, rings([1, 2.32, 4.25, 6.63], [0.25, 0.12, 0.07, 0.04]), 0.35); break;
      case 'glass:knock': b = ping(880, rings([1, 2.32, 4.25, 6.63], [0.4, 0.2, 0.1, 0.05]), 0.5); break;
      case 'glass:tick': b = ping(3520, rings([1, 2.7], [0.03, 0.015]), 0.06); break;
      case 'glass:swish': b = burst('white', { type: 'bandpass', f: sweep(2000, 6000, 3000), q: 3 }, d, s, sw); break;
      case 'glass:thump': b = Y.mix(ping(440, rings([1, 2.32], [0.3, 0.12]), 0.4), Y.sub({ f: 120, dur: 0.1, harmonics: 0.2, env: hit(0.1, 0.003), gain: 0.7 })); break;
      case 'glass:air': b = burst('white', { type: 'bandpass', f: 5000, q: 2 }, d, s, false); break;
      // wood — hollow, short, pitched
      case 'wood:tap': b = Y.mix(ping(620, rings([1, 2.76, 5.4], [0.05, 0.03, 0.015]), 0.12), Y.gain(burst('white', { type: 'bandpass', f: 2500, q: 1 }, 0.006, s), 0.6)); break;
      case 'wood:knock': b = Y.mix(ping(260, rings([1, 2.76, 5.4], [0.09, 0.05, 0.02]), 0.2), Y.gain(burst('white', { type: 'bandpass', f: 1800, q: 1 }, 0.008, s), 0.6)); break;
      case 'wood:tick': b = ping(1500, rings([1, 2.76], [0.02, 0.01]), 0.03); break;
      case 'wood:swish': b = burst('pink', { type: 'bandpass', f: sweep(300, 1200, 400), q: 1.1 }, d, s, sw); break;
      case 'wood:thump': b = ping(120, rings([1, 2.3], [0.12, 0.05]), 0.25, 0.003); break;
      case 'wood:air': b = burst('pink', { type: 'lowpass', f: 700 }, d, s, false); break;
      // digital — square-ish blips and filtered noise
      case 'digital:tap': b = ping(880, rings([1, 3, 5, 7], [0.04, 0.04, 0.04, 0.04], [1, 0.33, 0.2, 0.14]), 0.05); break;
      case 'digital:knock': b = Y.mix(ping(660, rings([1, 3, 5], [0.03, 0.03, 0.03], [1, 0.33, 0.2]), 0.04), { buffer: ping(440, rings([1, 3, 5], [0.06, 0.05, 0.05], [1, 0.33, 0.2]), 0.08), at: 0.035 }); break;
      case 'digital:tick': b = ping(1760, rings([1, 3], [0.01, 0.01], [1, 0.33]), 0.015); break;
      case 'digital:swish': b = burst('white', { type: 'bandpass', f: sweep(800, 5000, 1500), q: 4 }, d, s, sw); break;
      case 'digital:thump': b = Y.sub({ f: 55, dur: 0.18, harmonics: 0.5, env: hit(0.18, 0.002), gain: 0.9 }); break;
      case 'digital:air': b = burst('white', { type: 'bandpass', f: 3000, q: 3 }, d, s, false); break;
      default:
        throw new Error(`Reel.foley.voice: no sound '${kind}' in the '${palette}' palette — the palettes: ${PALETTES.join(' ')}; the kinds: ${KINDS.join(' ')}`);
    }
    if (kind === 'air') b = Y.seamless(b, 0.05);
    return Y.normalize(b, { peak: -3 });
  }

  // ══════════════════════════ the player: listening ═════════════════════════
  /** The picture the player shows, sampled (see extract): every scene's marks, the camera, the tracks, the cuts, the worlds. */
  function listen() {
    const In = R.internals,
      N = R.SCENES,
      STARTS = R.SCENE_STARTS,
      DURS = R.SCENE_DURS,
      D = R.DURATION,
      step = 1 / SCAN,
      pick = items => items.filter(m => m.kind === 'text' || m.kind === 'figure').map(m => ({ kind: m.kind, block: m.block || null, text: m.text == null ? null : String(m.text), x: m.x, y: m.y, w: m.w, h: m.h, settled: m.settled !== false, plate: !!m.plate })),
      marksAt = (i, t) => pick(R.marks(i, { at: clamp(t, 0, DURS[i]) })),
      tl = { scenes: [], camera: null, tracks: [], cuts: [], worlds: [] };
    for (let i = 0; i < N; i++) {
      const samples = [];
      for (let j = 0; j * step < DURS[i] - 1e-6; j++) samples.push({ t: j * step, items: marksAt(i, j * step) });
      tl.scenes.push({ i, start: STARTS[i], dur: DURS[i], samples });
    }
    const camOn = R.camera && R.ext && R.ext('camera') && typeof R.camera.at === 'function',
      camState = T => {
        const s = R.camera.at(T);
        return { T, i: In.sceneAt(T), x: s.x, y: s.y, zoom: s.zoom, rot: s.rot, sx: s.sx, sy: s.sy, sr: s.sr, shake: s.shake || 0 };
      };
    if (camOn) {
      tl.camera = [];
      for (let j = 0; j * step < D - 1e-6; j++) tl.camera.push(camState(j * step));
    }
    const trOn = R.tracks && R.ext && R.ext('tracks') && R.tracks.list.length;
    if (trOn)
      for (const t of R.tracks.list) {
        const samples = [];
        for (let j = 0; j * step < D - 1e-6; j++) {
          const s = R.tracks.state(t.id, j * step);
          samples.push({ T: j * step, x: s.x, y: s.y, scale: s.scale, visible: !!s.visible && (s.alpha == null || s.alpha > 0.02) });
        }
        tl.tracks.push({ id: t.id, depth: t.depth, layer: t.layer, size: t.size, samples });
      }
    for (let i = 0; i < N; i++) {
      const tr = In.transitionFor(i) || {};
      if (i > 0 || tr.intro) tl.cuts.push({ T: STARTS[i], i, type: tr.type, duration: tr.duration });
    }
    const wp = R.worlds && R.worlds.active && R.worlds.active() ? R.worlds.plan() : null;
    if (wp) for (const c of wp.changes) tl.worlds.push({ T: c.T, i: In.sceneAt(c.T), duration: c.via && c.via.duration, cut: !!c.cut, to: c.toStyle });
    // the exact onsets: bisection on the same functions, to well under a millisecond
    const bisect = (f, a, b) => {
      for (let k = 0; k < 12; k++) {
        const m = (a + b) / 2;
        if (f(m)) b = m;
        else a = m;
      }
      return b;
    };
    // the pixels of a region of scene i at local t (raw: no camera, no hooks — where the marks are), into one pooled buffer
    let px = null;
    const region = (i, t, r) => {
      px = px || In.buffer('foley:px');
      const was = R.qa.mute,
        marking = R.qa.marking;
      R.qa.mute = true;
      R.qa.marking = true; // the onset of a 2D figure: a 3D shot behind it need not be lit (and its motion is no onset)
      try {
        In.renderScene(px, i, clamp(t, 0, DURS[i]), { hooks: false });
      } finally {
        R.qa.mute = was;
        R.qa.marking = marking;
      }
      const s = px.canvas.width / W;
      return px.getImageData(Math.floor(r.x * s), Math.floor(r.y * s), Math.max(1, Math.round(r.w * s)), Math.max(1, Math.round(r.h * s))).data;
    };
    // the share of a region's pixels that changed visibly (more than 60 summed over R, G, B)
    const changed = (p, q) => {
      let n = 0;
      for (let k = 0; k < p.length; k += 4) if (Math.abs(p[k] - q[k]) + Math.abs(p[k + 1] - q[k + 1]) + Math.abs(p[k + 2] - q[k + 2]) > 60) n++;
      return n / (p.length / 4);
    };
    tl.refine = {
      mark: (i, test, a, b) => bisect(t => test(marksAt(i, t)), a, b),
      /**
       * When the pixels of the box `r` start to change for a figure first reported at local `tm`: the earliest time in
       * [tm, tm + 0.6] at which 0.4 % of the box differs from how it looked just before the report — frame by frame, then
       * bisected. null when nothing changes there (a mark of something that is not drawn yet).
       */
      onset: (i, r, tm) => {
        const a = Math.max(0, tm - 1 / SCAN),
          ref = region(i, a, r),
          moved = t => changed(region(i, t, r), ref) > 0.004;
        let lo = a;
        for (let t = Math.min(tm, a + 1 / 96); t <= Math.min(DURS[i], tm + 0.6) + 1e-9; t += 1 / 24) {
          if (moved(t)) return bisect(moved, lo, t);
          lo = t;
        }
        return null;
      },
      camera: (test, a, b) => {
        const sp = T => {
          const p = project(camState(T), 1, W / 2, 935),
            q = project(camState(T - 0.002), 1, W / 2, 935);
          return Math.hypot(p[0] - q[0], p[1] - q[1]) / 0.002;
        };
        return bisect(T => test(camState(T), sp(T)), a, b);
      },
      track: (id, test, a, b) => bisect(T => test(R.tracks.state(id, T)), a, b),
    };
    return tl;
  }
  /** The style that paints global T (a living-styles video changes material with its world). */
  function styleAt(T) {
    const In = R.internals,
      i = In.sceneAt(T),
      st = In.styleOf(i, T - R.SCENE_STARTS[i]);
    return (st && st.id) || null;
  }

  /**
   * What audio.js adds once the picture can be read: the foley events (audio.js buffer events on the fx bus, ids 'f0', …)
   * with their recipes, and the spatial placement of the session's own sounds (in place: pan, gain, panAt, lowpass).
   * `A` = { cfg (null: no foley), spatial, events (the session's), seed, starts, duration }. → { events, recipes, heard }
   */
  function compose(A) {
    const tl = listen(),
      heard = extract(tl, A.cfg || DEFAULT),
      recipes = {},
      events = [],
      cfg = A.cfg;
    const trackDepth = id => {
      const t = (tl.tracks || []).find(x => x.id === id);
      return t ? (t.layer === 'hud' ? 1 : num(t.depth) ? t.depth : 1) : 1;
    };
    const zoomAt = T => (tl.camera && tl.camera.length ? nearestCam(tl.camera, T).zoom : 1);
    if (cfg) {
      const existing = A.events.filter(e => e.type === 'fx' || (e.type === 'buffer' && !e.bed));
      const kept = dedup(thin(heard, cfg.density), existing, DEDUP);
      kept.forEach((e, k) => {
        const pal = cfg.palette || STYLE_PALETTE[styleAt(e.t)] || 'soft',
          long = e.kind === 'swish' || e.kind === 'air',
          dur = e.kind === 'air' ? 1 : long ? Math.round(clamp(e.dur || 0.4, 0.2, 2) * 20) / 20 : 0,
          fast = e.what === 'whip',
          key = `foley:${pal}:${e.kind}${long ? ':' + dur : ''}${fast ? ':fast' : ''}`;
        if (!recipes[key]) recipes[key] = { kind: 'data', data: voice(pal, e.kind, dur || null, R.seedOf('foley', pal, e.kind), fast) };
        const r = R.rng(R.seedOf(A.seed, 'foley', k)),
          dist = A.spatial ? distance(e.depth, zoomAt(e.t)) : { gain: 1, lowpass: 0 },
          ev = {
            type: 'buffer',
            key,
            t: e.t,
            gain: LEVEL[e.kind] * clamp(e.gain, 0, 2) * cfg.gain * dist.gain,
            bus: 'fx',
            pan: A.spatial ? panOf(e.x) : 0,
            rate: e.pitch * (1 + (r() - 0.5) * 0.08), // ±4 %: no two taps are the same tap
            loop: e.kind === 'air',
            foley: e.what,
            id: 'f' + k,
          };
        if (e.kind === 'air') {
          ev.end = e.t + e.dur + 0.15;
          ev.fadeIn = 0.06;
          ev.fadeOut = 0.15;
          const lv = e.level;
          ev.gainAt = T => interp(lv, T);
        }
        if (A.spatial && e.path && e.path.length > 1) {
          const p = e.path;
          ev.panAt = T => interp(p, T);
          ev.pan = interp(p, e.t);
        }
        if (dist.lowpass) ev.lowpass = dist.lowpass;
        events.push(ev);
      });
    }
    // spatial: the session's own sounds — a `source` (a track id or a point), or (an sfx without pan) the visual event nearest it
    if (A.spatial)
      for (const e of A.events) {
        if (e.source != null) place(e, e.source, tl, trackDepth, zoomAt);
        else if (e.src === 'sfx' && e.pan == null) {
          let best = null;
          for (const h of heard) if (num(h.x) && Math.abs(h.t - e.t) <= NEAR && (!best || Math.abs(h.t - e.t) < Math.abs(best.t - e.t))) best = h;
          if (best) e.pan = panOf(best.x);
        }
      }
    return { events, recipes, heard, timeline: tl };
  }
  /** Put one of the session's sounds where its `source` is: a track (its pan follows the track) or a point. */
  function place(e, src, tl, trackDepth, zoomAt) {
    if (typeof src === 'string') {
      const tr = (tl.tracks || []).find(x => x.id === src);
      if (!tr) return;
      const depth = trackDepth(src),
        cam = T => (tl.camera && tl.camera.length ? nearestCam(tl.camera, T) : null),
        path = tr.samples.map(s => [s.T, panOf((tr.layer === 'hud' ? [s.x] : project(cam(s.T), depth, s.x, s.y))[0])]),
        dist = distance(depth, zoomAt(e.t));
      e.pan = interp(path, e.t);
      if (e.type === 'buffer') e.panAt = T => interp(path, T);
      e.gain = (e.gain == null ? 1 : e.gain) * dist.gain;
      if (dist.lowpass) e.lowpass = dist.lowpass;
      return;
    }
    const depth = num(src.depth) ? src.depth : 1,
      cam = tl.camera && tl.camera.length ? nearestCam(tl.camera, e.t) : null,
      x = project(cam, depth, src.x, num(src.y) ? src.y : H / 2)[0],
      dist = distance(depth, zoomAt(e.t));
    e.pan = panOf(x);
    e.gain = (e.gain == null ? 1 : e.gain) * dist.gain;
    if (dist.lowpass) e.lowpass = dist.lowpass;
  }

  /** What the build checks: the `foley` spec, `mix.spatial`, and every `source`. */
  function validate(video) {
    const out = [];
    if (!isObj(video)) return out;
    const f = read(video.foley);
    out.push(...f.problems);
    const mix = isObj(video.mix) ? video.mix : null;
    if (mix && mix.spatial != null && typeof mix.spatial !== 'boolean') out.push(`mix.spatial: true or false — sound panned where its source is on screen (on with foley) — got ${quote(mix.spatial)}`);
    const ids = (Array.isArray(video.tracks) ? video.tracks : []).filter(isObj).map(t => String(t.id));
    for (const s of sources(video)) {
      const p = checkSource(s.source, s.where, ids);
      if (p) out.push(p);
      else if (mix && mix.spatial === false) out.push(`${s.where}: a source places the sound on screen, and mix.spatial is false — drop the source, or mix.spatial`);
      else if (s.bus === 'voice') out.push(`${s.where}: the voice stays centred — a sound with a source plays on fx or bed`);
    }
    return out;
  }

  R.foley = { read, spatialOn, sources, checkSource, panOf, distance, project, keysOf, extract, thin, dedup, voice, listen, compose, interp, PALETTES, KINDS, STYLE_PALETTE, PRIORITY, LEVEL, DEDUP, NEAR, WIDTH, SCAN, last: null };
  R.extend({
    id: 'foley',
    order: 62,
    about:
      "automatic foley and spatial sound — `foley: 'auto' | { density, palette, gain }` listens to the picture (Reel.marks, the camera, the tracks, the cuts, the world changes) and places Reel.synth taps, knocks, ticks, swishes, thumps and air at their exact times on the fx bus, never doubling a sound the video makes; every foley sound (and an sfx, cue or bed with a `source`) is panned where its cause is on screen and placed at its depth; `mix: { spatial: false }` turns that off",
    keys: { video: ['foley'], audio: ['foley'], mix: ['spatial'] },
    validate,
  });
})(typeof window !== 'undefined' ? window : globalThis);
