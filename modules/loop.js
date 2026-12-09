/* modules/loop.js — loop mode, the picture side: phases and noise that close over the video, and the seam's audit */
/**
 * A //@loop on video has no end: its last frame runs into its first. The engine plays it that way (no opening wipe from
 * blank and no closing fade in the picture; scene 1 is cut into from the LAST scene, so the wrap is a cut like any other;
 * blocks, titles and actors are present from their scene's first frame); the camera's video-level moves and the tracks
 * read a time at or past the end as the same instant at the start (modules/camera.js, modules/tracks.js). What a scene's
 * own code moves must close by itself — these give it motion that does:
 *
 *   S.cycle(n)                  0…1, completing exactly n cycles over the video (n a whole number ≥ 1): Reel.loop.phase(S.T, n)
 *   Reel.loop.phase(T, n = 1)   the same at global seconds T
 *   Reel.loop.noise(T, o)       −1…1 organic wander that closes over the video: value noise sampled on a circle whose
 *                               circumference is `speed` × the period, so it wanders as fast as Reel.noise.wob(t, seed, speed).
 *                               o = { seed: 0, speed: 1, period: the video's length }
 *   Reel.loop.audit()           [{ layer, what }]: every layer that does not close its cycle — the frame count, the
 *                               video's camera, the tracks, the beat grid, the captions, a moving texture. `reely loopqa`
 *                               prints them beside what it measures on the pixels.
 *
 * Phase and noise are defined in any video (they close over its length); only //@loop on plays the seam.
 */
(function (root) {
  'use strict';
  const R = root.Reel;
  const TAU = 2 * Math.PI,
    quote = v => JSON.stringify(v),
    num = v => typeof v === 'number' && isFinite(v);
  const metaOf = () => root.__PAGE_META__ || R.meta || root.__VIDEO_META__ || {};
  const on = () => metaOf().loop === 'on';
  let NARRATION = null; // the narration manifest's timing part (boot)

  /** n whole cycles over the video: fract(n · T / D). */
  function phase(T, n = 1, who = 'Reel.loop.phase') {
    if (!num(T)) throw new Error(`${who}: T must be seconds — got ${quote(T)}`);
    if (!(Number.isInteger(n) && n >= 1)) throw new Error(`${who}: n is how many whole cycles fit the video — 1, 2, 3 … (a fraction would not close) — got ${quote(n)}`);
    const D = R.DURATION,
      x = (n * T) / D;
    return x - Math.floor(x);
  }
  /** Organic wander that closes: value noise on a circle (see the reference). */
  function noise(T, o = {}) {
    if (!num(T)) throw new Error(`Reel.loop.noise: T must be seconds — got ${quote(T)}`);
    if (o === null || typeof o !== 'object') throw new Error(`Reel.loop.noise(T, { seed, speed, period }) — got ${quote(o)}`);
    const seed = o.seed == null ? 0 : o.seed,
      speed = o.speed == null ? 1 : o.speed,
      P = o.period == null ? R.DURATION : o.period;
    if (!num(seed)) throw new Error(`Reel.loop.noise: seed is a number — got ${quote(o.seed)}`);
    if (!(num(speed) && speed > 0)) throw new Error(`Reel.loop.noise: speed is how fast it wanders (as Reel.noise.wob's), above 0 — got ${quote(o.speed)}`);
    if (!(num(P) && P > 0)) throw new Error(`Reel.loop.noise: period is seconds above 0 (default the video's length) — got ${quote(o.period)}`);
    const a = (TAU * T) / P,
      r = (speed * P) / TAU,
      cx = 31.7 + seed * 7.13, // every seed walks its own circle, away from the lattice's axes
      cy = 17.3 - seed * 3.71;
    return R.noise.n2(cx + r * Math.cos(a), cy + r * Math.sin(a), seed | 0) * 2 - 1;
  }

  /** Every layer that does not close its cycle over the wrap: [{ layer, what }] (see the reference). */
  function audit() {
    const out = [],
      D = R.DURATION,
      meta = metaOf(),
      fps = +meta.fps > 0 ? +meta.fps : 24,
      frames = D * fps;
    if (Math.abs(frames - Math.round(frames)) > 1e-6)
      out.push({ layer: 'the length', what: `the video is ${+D.toFixed(4)} s = ${+frames.toFixed(2)} frames at ${fps} fps — a loop is a whole number of frames, or the wrap repeats or drops one: make the total ${(Math.round(frames) / fps).toFixed(4)} s` });
    const cam = R.ext && R.ext('camera');
    if (cam && typeof cam.closes === 'function') out.push(...cam.closes());
    if (R.tracks && typeof R.tracks.closes === 'function') out.push(...R.tracks.closes());
    const B = R.beats;
    if (B && typeof B.has === 'function' && B.has()) {
      const g = B.grid,
        n = D / g.beat;
      if (Math.abs(n - Math.round(n)) * g.beat > 1 / fps / 2)
        out.push({ layer: 'the beat grid', what: `the video is ${n.toFixed(2)} beats long (${+g.tempo.toFixed(3)} BPM) — the music and S.pulse do not land on the beat at the wrap: make it a whole number of bars (\`reely narrate --grid bar\`, or //@durations that add up to bars)` });
    }
    const words = (NARRATION && NARRATION.scenes) || null;
    if (words && words.length) {
      const last = words[words.length - 1].words || [],
        first = words[0].words || [];
      const tail = last.length ? D - last[last.length - 1][2] : null,
        head = first.length ? first[0][1] : null;
      if (tail != null && head != null && tail + head > 1.2)
        out.push({ layer: 'the narration', what: `${(tail + head).toFixed(2)} s without a word across the wrap (${tail.toFixed(2)} s after the last, ${head.toFixed(2)} s before the first) — the joint has dead air: narrate with --lead 0.3 --tail 0.25` });
    }
    const tex = R.texture && R.texture.info ? R.texture.info() : null;
    if (tex && tex.mode === 'live')
      out.push({ layer: 'the texture', what: `the style's texture moves (live) and does not repeat at the loop's length — the wrap shows a new grain: //@texture static (or let it move only inside a scene: texture: { accent, from, to })` });
    return out;
  }

  // ── the seam: what the wrap from the last scene into the first IS (`loop: { seam }` next to `scenes`) ─────────────
  const SEAMS = ['auto', 'match', 'morph', 'cut'],
    isObj = v => v && typeof v === 'object' && !Array.isArray(v),
    blocksOf = sc => (!isObj(sc) ? [] : Array.isArray(sc.blocks) ? sc.blocks : sc.block ? [sc.block] : []),
    early = at => (num(at) && at <= 0) || at === '@start';
  /** The first library object a scene's blocks show (a figure's, a comparison side's, a flow step's…), or null. */
  function objectOf(sc, has) {
    for (const b of blocksOf(sc)) {
      if (!isObj(b)) continue;
      const cands = [b.object, b.left && b.left.object, b.right && b.right.object].concat(Array.isArray(b.steps) ? b.steps.map(x => x && x.object) : []);
      for (const o of cands) if (typeof o === 'string' && (!has || has(o))) return o;
    }
    return null;
  }
  /** Does a scene show a figure a match can carry (a block that draws a picture, not a kinetic or a pin)? first: on its first frame too. */
  function figured(sc, first) {
    return blocksOf(sc).some(b => isObj(b) && !['kinetic', 'pin'].includes(b.type) && (!first || (b.at == null && b.land == null) || b.enter === 'none' || early(b.at)));
  }
  /**
   * The cut a //@loop on video's wrap takes — pure (tests/unit/loop.test.js). video: the definition; has(name): is it a
   * library object. → { spec (a transition for scene 1, or null: the scene's own / the style's cut), why, problems }.
   *   'auto'   a morph when the last scene and the first show two different library objects (the one turns into the
   *            other across the seam), a match when both show a figure (the last scene's figure travels into the
   *            first's: a carried mark), else the style's own cut
   *   'match' · 'morph' · 'cut'   that, or a problem when the scenes cannot carry it
   *   any other transition name, or a spec { type, duration, … }: that cut
   * Scene 1's own `transition` always wins (a seam is the default, never an override).
   */
  function seamFor(video, has) {
    const out = { spec: null, why: '', problems: [] },
      L = isObj(video) && video.loop;
    if (L == null || L === false) return out;
    if (!isObj(L)) {
      out.problems.push(`loop: { seam: 'auto' | 'match' | 'morph' | 'cut' | <a transition> } — got ${quote(L)}`);
      return out;
    }
    for (const k of Object.keys(L)) if (k !== 'seam' && k !== 'narration') out.problems.push(`loop: no key '${k}' (it takes seam, narration)`);
    const nar = L.narration; // tools/across.py lays the narration out; here only its shape
    if (nar != null && nar !== false && nar !== 'across' && !(isObj(nar) && Object.keys(nar).every(k => k === 'across') && typeof nar.across === 'string' && /^(auto|@.*\w.*)$/.test(nar.across.trim())))
      out.problems.push(`loop.narration: 'across' (the last sentence runs on across the wrap into scene 1) or { across: '@word' } (the first word heard after the wrap) — got ${quote(nar)}`);
    else if (nar && Array.isArray(video.scenes) && video.scenes.length < 2) out.problems.push("loop.narration 'across': a loop of one scene has no cut for the sentence to run across — give it a second scene");
    const want = L.seam == null ? 'auto' : L.seam,
      scenes = Array.isArray(video.scenes) ? video.scenes : [],
      n = scenes.length;
    if (!(typeof want === 'string' || isObj(want))) {
      out.problems.push(`loop.seam: ${SEAMS.map(x => `'${x}'`).join(' | ')}, a transition's name or a spec { type, duration } — got ${quote(want)}`);
      return out;
    }
    if (n < 2) {
      out.why = 'one scene: the loop has no cut, its picture closes by itself';
      return out;
    }
    const first = scenes[0],
      last = scenes[n - 1],
      own = isObj(first) && isObj(first.transition) && first.transition.type != null;
    if (own) {
      out.why = "scene 1 writes its own transition: that is the seam";
      return out;
    }
    const a = objectOf(last, has),
      b = objectOf(first, has),
      canMatch = figured(last, false) && figured(first, true);
    const keep = isObj(first) && isObj(first.transition) ? first.transition : {}; // { intro: false }, a duration…
    const morph = () => ({ spec: Object.assign({ type: 'morph', from: a, to: b, duration: 1 }, keep), why: `the last scene's ${a} turns into scene 1's ${b} across the seam` });
    const match = () => ({ spec: Object.assign({ type: 'match', from: 'figure', to: 'figure', duration: 0.9 }, keep), why: "the last scene's figure travels into scene 1's: a carried mark" });
    if (want === 'auto') {
      const got = a && b && a !== b && canMatch ? morph() : canMatch ? match() : { spec: null, why: "no figure in the last scene and on scene 1's first frame to carry: the style's own cut" };
      return Object.assign(out, got);
    }
    if (want === 'morph') {
      if (!(a && b)) out.problems.push(`loop.seam 'morph': the last scene and scene 1 each need a block with a library object (${a ? `scene ${n} has ${a}` : `scene ${n} shows none`}, ${b ? `scene 1 has ${b}` : 'scene 1 shows none'}) — or seam: 'match' / 'auto'`);
      else if (!canMatch) out.problems.push(`loop.seam 'morph': scene 1's block must be there on its first frame (no at / land, or enter: 'none') for the seam to land on it`);
      else Object.assign(out, morph());
      return out;
    }
    if (want === 'match') {
      if (!canMatch) out.problems.push(`loop.seam 'match': the last scene needs a block with a figure and scene 1 one on its first frame (no at / land, or enter: 'none') — or seam: 'auto' (the style's cut when there is nothing to carry)`);
      else Object.assign(out, match());
      return out;
    }
    if (want === 'cut') return Object.assign(out, { spec: Object.assign({}, keep, { type: 'cut' }), why: 'a hard cut: the wrap is a new picture' });
    const spec = typeof want === 'string' ? { type: want } : Object.assign({}, want);
    if (typeof spec.type !== 'string') out.problems.push(`loop.seam: a spec names its type — { type: 'push', dir: 'left' } — got ${quote(want)}`);
    else {
      out.spec = Object.assign({}, keep, spec);
      out.why = `a ${spec.type} cut, as written`;
    }
    return out;
  }
  /** Lay the seam under scene 1 when the page registers its video (R.video), so every reader — the build's checks of a
   *  match or a morph, the player, the sound of the cut — sees one transition. Outside //@loop on nothing happens. */
  const has = name => !!(R.objects && R.objects.has && R.objects.has(name));
  if (typeof R.video === 'function') {
    const own = R.video;
    R.video = def => {
      if (on() && isObj(def) && def.loop != null && def.loop !== false && Array.isArray(def.scenes) && def.scenes.length > 1) {
        const got = seamFor(def, has);
        if (!got.problems.length && got.spec) {
          def = Object.assign({}, def);
          def.scenes = def.scenes.slice();
          def.scenes[0] = Object.assign({}, def.scenes[0], { transition: got.spec });
          SEAM = got;
        } else SEAM = got;
      }
      return own(def);
    };
  }
  let SEAM = null; // what the seam resolved to (Reel.loop.seam())

  const api = { phase, noise, audit, on, period: () => R.DURATION, seamFor, objectOf, seam: () => SEAM };
  const def = R.extend({
    id: 'loop',
    order: 40,
    about:
      'loop mode, the picture side: S.cycle(n) / Reel.loop.phase(T, n) and Reel.loop.noise(T, { seed, speed }) close over the video; Reel.loop.audit() names every layer that does not close its cycle (`reely loopqa` measures the seam)',
    keys: { video: ['loop'], meta: ['loop', 'outro'] },
    boot(env) {
      NARRATION = env.narration || null;
    },
    /** S.cycle(n): n whole cycles over the video, at the scene's global time. */
    scene(S) {
      if (!('cycle' in S)) {
        const who = `scene ${S.i + 1}: S.cycle`;
        S.cycle = (n = 1) => phase(S.T, n, who);
      }
    },
    /**
     * record.py's scene cache: in a loop scene 1 is cut into from the LAST scene, so its first frames depend on that scene
     * too ('' outside a loop or with one scene: the fingerprints stay as they were).
     */
    fingerprint(i) {
      const n = R.SCENES,
        v = R._video;
      if (i !== 0 || !on() || !(n > 1) || !v || !Array.isArray(v.scenes)) return '';
      const ser = x => JSON.stringify(x === undefined ? null : x, (k, val) => (typeof val === 'function' ? 'fn:' + val.toString() : val));
      return `|wrap:${ser(v.scenes[n - 1])}:${ser((v.titles || [])[n - 1])}:${(R.SCENE_DURS || [])[n - 1]}`;
    },
    /** Build time: a closing fade asked of a loop (it would be a blink at every pass). */
    validate(video, env) {
      const meta = (env && env.meta) || metaOf();
      if (meta.loop === 'on' && meta.outro != null && +meta.outro > 0)
        return [`//@outro ${meta.outro} fades the last frame to //@bg, and a //@loop on video has no last frame (it runs into its first) — remove //@outro`];
      if (video && video.loop != null && video.loop !== false) {
        if (meta.loop !== 'on') return ["loop: { seam } is the wrap of a //@loop on video, and this one has no //@loop on — add it to the meta block, or remove `loop`"];
        return seamFor(video, has).problems;
      }
      return [];
    },
  });
  for (const k of Object.keys(api)) if (!(k in def)) def[k] = api[k];
  R.loop = def;
})(typeof window !== 'undefined' ? window : globalThis);
