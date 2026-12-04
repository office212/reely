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

  const api = { phase, noise, audit, on, period: () => R.DURATION };
  const def = R.extend({
    id: 'loop',
    order: 40,
    about:
      'loop mode, the picture side: S.cycle(n) / Reel.loop.phase(T, n) and Reel.loop.noise(T, { seed, speed }) close over the video; Reel.loop.audit() names every layer that does not close its cycle (`reely loopqa` measures the seam)',
    keys: { meta: ['loop', 'outro'] },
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
      return [];
    },
  });
  for (const k of Object.keys(api)) if (!(k in def)) def[k] = api[k];
  R.loop = def;
})(typeof window !== 'undefined' ? window : globalThis);
