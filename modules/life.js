/* modules/life.js — secondary motion: a settled scene stays alive */
/**
 * A 2D block scene lands its block in the first half of the scene and then, under a slow camera, holds still — the
 * stillness that costs the most viewers (tools/retention.py). `life: 'auto'` next to `scenes` (or on a scene) keeps the
 * settled scene moving, every move DIRECTED by the narration — never a boil:
 *
 *   reframe   on each new phrase of the say the content re-frames: the camera's hand on the content (the background
 *             follows at 40 % of it, at its parallax, so the encoder pays little for the ground) sets off to a new framing
 *             — a step 1–5 % in or out (in, then out: a zoom-out keeps wide text inside the safe
 *             zone) and ≈ 1.6 % of the width to one side, the next phrase the other side — and slows
 *             into it until the next phrase (at most 2.2 s).
 *             The first framing is the authored one: frame 0 of a scene is its composed picture. A step needs 1.1 s of
 *             the scene behind it (the cut into it first) and 0.6 s before its end. Under //@loop on the last step
 *             returns to the authored framing by the scene's end, so the wrap closes. The camera's safe guard holds the
 *             text in the safe zone as for any move.
 *   accent    on the words the voice leans on (*starred* words first, then the words the voice stresses, then long
 *             content words; at least 1.2 s apart, none in the first 0.6 s or the last 0.4 s) the content kicks 3 % closer
 *             and dies back, and every settled hero picture
 *             of the scene (a figure's object, a comparison's two, a counter's icon, a zoom's source) kicks: it swells
 *             ≈ 5 % and lifts, on the word, then settles — with the motion signature's overshoot, or as a plain swell
 *             in a style that has none (noir, woodcut, watercolor …). A picture still entering is left alone.
 *
 * `life: 'auto'` (or true) takes both parts in the style's idiom; `life: false` on a scene turns it off there (on the video:
 * off everywhere, a scene may still ask); `life: { reframe: 0…2 | false, accent: 0…2 | false }` scales a part (1: as
 * above). A scene without blocks, one that cuts inside itself (`punch`, `coverage`), a droste scene and a 3D or GPU
 * style get no reframe; the accent needs hero pictures and, for its words, a narration manifest (without one: no accent,
 * the reframe steps every 2.4 s). Everything is a pure function of the scene's time and its words. A video that does not
 * write `life` renders exactly as before: nothing is installed. The scaffolds (`reely new`, `reely concepts --scaffold`,
 * series episodes) write `life: 'auto'` into a new video.
 */
(function (root) {
  'use strict';
  const R = root.Reel;
  const plain = v => !!v && typeof v === 'object' && !Array.isArray(v),
    num = v => typeof v === 'number' && isFinite(v),
    quote = v => JSON.stringify(v),
    clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const KEYS = ['reframe', 'accent'];
  /** The re-frame between phrases: zoom steps (× amount), a sideways and a vertical shift (share of the frame), timing. */
  const REFRAME = { zoom: [0.04, -0.02, 0.052, -0.012, 0.03, -0.024], x: 0.016, y: 0.005, world: 0.4, len: 2.2, first: 1.1, tail: 0.6, pause: 0.18, every: 2.4, minLen: 0.35 };
  /** The accent on a stressed word: the swell, the lift (share of the picture's size), its rise and how it dies away. */
  const ACCENT = { swell: 0.05, lift: 0.014, kick: 0.03, rise: 0.08, decay: 0.26, hz: 1.6, lead: 0.05, gap: 1.2, start: 0.6, tail: 0.4, per: 1.8, minSize: 120 };
  /** The styles' idioms: a factor on each part (false: none). Pixel styles move in whole art pixels — no swell there. */
  const STYLES = {
    pixel: { accent: false },
    dotmatrix: { accent: false },
    thermal: { accent: false },
    noir: { reframe: 0.8, accent: 0.7 },
    woodcut: { reframe: 1, accent: 0.8 },
    watercolor: { reframe: 0.9, accent: 0.8 },
    realistic: false,
    three3d: false,
    space: false,
  };
  const SENTENCE_OR_CLAUSE = /[.!?…,;:—–]["'”’)\]]*$/;
  const STOP = new Set(
    'the a an and or but of to in on at for with from by is are was were be been being it its this that these those as so than then there their they them we you your our he she his her i my me not no do does did have has had will would can could just very also into over under about after before when where which what who why how more most some any all each every only even still really'.split(
      ' ',
    ),
  );

  const env = { video: null, loop: false, on: false, voice: null };
  let PLANS = [],
    ambientFn = null;
  const videoOf = () => env.video || R._video || {};
  const defOf = i => {
    const v = videoOf(),
      sc = Array.isArray(v.scenes) ? v.scenes[i] : null;
    return sc && typeof sc === 'object' ? sc : null;
  };
  const styleOf = () => (R.internals && R.internals.activeStyle && R.internals.activeStyle()) || R.style || {};
  const factor = v => (v === false || v == null ? 0 : v === true ? 1 : num(v) ? clamp(v, 0, 2) : 0);
  /** Whether a video (or a scene) writes life on: 'auto', true or an object. */
  const asks = v => v === 'auto' || v === true || plain(v);
  /** Scene i's life — { reframe, accent } factors — or null: the video's and the scene's keys and the style's idiom. */
  function settings(i, st) {
    const v = videoOf().life,
      sc = defOf(i),
      s = sc ? sc.life : undefined;
    if (s === false || !(s != null ? asks(s) : asks(v))) return null;
    if (!sc || !(sc.block || (Array.isArray(sc.blocks) && sc.blocks.length) || sc.kinetic)) return null;
    st = st || styleOf();
    const id = String(st.id || st.name || '').split('@')[0],
      idiom = st.life !== undefined ? st.life : STYLES[id];
    if (idiom === false || st.gpu || st.three) return null;
    const out = { reframe: 1, accent: 1 };
    for (const src of [plain(v) ? v : null, plain(s) ? s : null]) if (src) for (const k of KEYS) if (src[k] !== undefined) out[k] = factor(src[k]);
    if (plain(idiom)) for (const k of KEYS) if (idiom[k] !== undefined) out[k] *= factor(idiom[k]);
    // a scene that cuts inside itself is judged on still content between its cuts; a droste scene refuses a camera
    if (sc.punch != null && sc.punch !== false) out.reframe = 0;
    if (sc.coverage != null && sc.coverage !== false) out.reframe = 0;
    if (sc.droste != null && sc.droste !== false) out.reframe = 0;
    if (videoOf().droste != null && videoOf().droste !== false && sc.droste !== false) out.reframe = 0;
    return out.reframe > 0 || out.accent > 0 ? out : null;
  }

  // ── the words (pure) ──────────────────────────────────────────────────────
  const bare = w => String(w).replace(/\*/g, '');
  const keyOf = w =>
    bare(w)
      .toLowerCase()
      .replace(/[^\p{L}\p{N}']/gu, '');
  /** Scene i's words, scene-local, the stars read and the voice's stress marked (when the page has the voice). */
  function wordsOf(i) {
    const ws = (R.sceneWords ? R.sceneWords(i) : []).map(w => ({ w: w.w, t0: w.t0, t1: w.t1 }));
    const voice = env.voice || root.__VOICE__;
    let stress = ws.map(() => false);
    if (voice && ws.length && R.kinetic && R.kinetic.stressOf) stress = R.kinetic.stressOf(ws, voice, R.SCENE_STARTS[i]);
    let on = false;
    return ws.map((x, k) => {
      let s = String(x.w),
        em = on;
      if (s[0] === '*') em = on = true;
      if (/\*[^\w*]*$/.test(s)) on = false;
      return { w: x.w, t0: x.t0, t1: x.t1, em, stress: !!stress[k] };
    });
  }
  /** The starts of the say's phrases after its first: a word after a pause of `pause` s or after a clause's punctuation. */
  function phraseStarts(words, pause = REFRAME.pause) {
    const out = [];
    for (let k = 1; k < words.length; k++) if (words[k].t0 - words[k - 1].t1 >= pause - 1e-9 || SENTENCE_OR_CLAUSE.test(bare(words[k - 1].w))) out.push(words[k].t0);
    return out;
  }
  /** The accent words: [{ t (the onset), word }] — starred, then stressed, then long content words; `gap` apart, ≤ dur / per. */
  function accentWords(words, dur, o = {}) {
    const gap = o.gap == null ? ACCENT.gap : o.gap,
      max = Math.max(0, Math.floor(dur / ACCENT.per));
    const cands = [];
    words.forEach(w => {
      const key = keyOf(w.w),
        long = key.replace(/'/g, '').length >= 6 && !STOP.has(key),
        pri = w.em ? 3 : w.stress ? 2 : long ? 1 : 0;
      if (pri) cands.push({ t: w.t0, pri, len: key.length, word: bare(w.w).replace(/[^\p{L}\p{N}'’-]+$/u, '') });
    });
    cands.sort((a, b) => b.pri - a.pri || b.len - a.len || a.t - b.t);
    const got = [];
    for (const c of cands) {
      if (got.length >= max) break;
      if (c.t < ACCENT.start || c.t > dur - ACCENT.tail) continue;
      if (got.some(g => Math.abs(g.t - c.t) < gap - 1e-9)) continue;
      got.push(c);
    }
    return got.sort((a, b) => a.t - b.t).map(c => ({ t: +c.t.toFixed(4), word: c.word }));
  }
  /** A seeded number 0…1 from (scene, n): the same on every frame and every machine. */
  function hash(a, b) {
    let h = (Math.imul(a + 1, 2654435761) ^ Math.imul(b + 7, 2246822519)) >>> 0;
    h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 3266489909) >>> 0;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  /**
   * The framings of a scene: [{ t (the step starts), len, z (zoom − 1), x, y (px) }] — the first at rest. starts: the
   * phrase starts (scene-local), dur: the scene's length, amount: the factor, i: the scene (seeds the sides), loop: the
   * last step returns to rest by the scene's end. Pure.
   */
  function framings(starts, dur, amount, i, loop, W = 1080, H = 1920) {
    const steps = [{ t: 0, len: 0, z: 0, x: 0, y: 0 }];
    let times = starts.filter(t => t >= REFRAME.first - 1e-9 && t <= dur - REFRAME.tail + 1e-9);
    if (!starts.length) for (let t = REFRAME.first + 0.3; t <= dur - REFRAME.tail; t += REFRAME.every) times.push(+t.toFixed(4));
    // steps at least 0.8 s apart: a phrase that follows the last step at once joins it
    const kept = [];
    for (const t of times) if (!kept.length || t - kept[kept.length - 1] >= 0.8 - 1e-9) kept.push(t);
    const side = hash(i, 99) < 0.5 ? 1 : -1;
    kept.forEach((t, n) => {
      const r = hash(i, n);
      steps.push({
        t,
        len: 0,
        z: amount * REFRAME.zoom[(n + i) % REFRAME.zoom.length],
        x: amount * REFRAME.x * W * (n % 2 ? -side : side) * (0.6 + 0.4 * r),
        y: amount * REFRAME.y * H * (hash(i, n + 50) - 0.5) * 2,
      });
    });
    if (loop && steps.length > 1) {
      const last = steps[steps.length - 1],
        t = Math.max(last.t + 0.8, dur - REFRAME.len - 0.05);
      if (t < dur - 0.1) steps.push({ t, len: 0, z: 0, x: 0, y: 0 });
      else Object.assign(last, { z: 0, x: 0, y: 0 });
    }
    for (let n = 1; n < steps.length; n++) {
      const next = steps[n + 1];
      steps[n].len = Math.max(REFRAME.minLen, Math.min(REFRAME.len, (next ? next.t : dur) - steps[n].t - 0.05));
    }
    return steps;
  }
  /** A step's curve: it sets off on the phrase and slows into the new framing — a gesture, then a drift that runs on to the next phrase. */
  const outCubic = k => 1 - Math.pow(1 - k, 3);
  /** The framing at scene-local t: { z, x, y } — eased from step to step. */
  function framingAt(steps, t) {
    let n = 0;
    while (n + 1 < steps.length && steps[n + 1].t <= t) n++;
    const cur = steps[n],
      prev = n > 0 ? steps[n - 1] : cur;
    if (n === 0) return { z: 0, x: 0, y: 0 };
    const k = cur.len > 0 ? outCubic(clamp((t - cur.t) / cur.len)) : 1;
    return { z: prev.z + (cur.z - prev.z) * k, x: prev.x + (cur.x - prev.x) * k, y: prev.y + (cur.y - prev.y) * k };
  }
  /**
   * The accent's envelope τ s after its onset (0 before): a rise of `rise` s, then a decay — a damped swing past rest
   * when the signature overshoots, a plain fall when it does not. Gone after ≈ 1.2 s.
   */
  function bump(tau, overshoot) {
    if (!(tau > 0) || tau > 1.4) return 0;
    if (tau < ACCENT.rise) {
      const u = tau / ACCENT.rise;
      return u * u * (3 - 2 * u);
    }
    const d = tau - ACCENT.rise,
      e = Math.exp(-d / ACCENT.decay);
    const v = overshoot ? e * Math.cos(2 * Math.PI * ACCENT.hz * d) : e;
    return tau > 1.2 ? v * (1 - (tau - 1.2) / 0.2) : v;
  }

  // ── the plan of a scene ──────────────────────────────────────────────────
  function planOf(i) {
    if (PLANS[i] !== undefined) return PLANS[i];
    const st = styleOf(),
      L = settings(i, st);
    if (!L) return (PLANS[i] = null);
    const dur = R.SCENE_DURS[i],
      words = wordsOf(i),
      id = String(st.id || st.name || '').split('@')[0];
    // the accent moves in the style's own manner: the active signature, else the style's (classic motion still asks)
    let sig = R.motion && R.motion.sigIn ? R.motion.sigIn({ i }) : null;
    if (!sig && R.motion && R.motion.signature) {
      try {
        sig = R.motion.signature(id);
      } catch (e) {
        sig = null;
      }
    }
    const plan = {
      scene: i,
      dur,
      reframe: L.reframe,
      accent: L.accent,
      steps: L.reframe > 0 ? framings(phraseStarts(words), dur, L.reframe, i, env.loop, R.W, R.H) : [{ t: 0, len: 0, z: 0, x: 0, y: 0 }],
      // under a loop an accent has died away before the scene's end: the wrap closes
      words: L.accent > 0 ? accentWords(words, dur).filter(w => !env.loop || w.t <= dur - 1.5) : [],
      overshoot: !sig || sig.overshoot > 0,
    };
    return (PLANS[i] = plan);
  }
  /** The camera's hand on the content: the scene's framing at T. */
  function cameraMod(state, T, S) {
    const p = planOf(S.i);
    if (!p) return state;
    const t = T - R.SCENE_STARTS[S.i],
      f = p.steps.length > 1 ? framingAt(p.steps, t) : { z: 0, x: 0, y: 0 },
      kick = kickAt(p, t);
    if (!f.z && !f.x && !f.y && !kick) return state;
    state.hz = (state.hz || 1) * (1 + f.z) * (1 + kick);
    if (REFRAME.world) {
      // a share of the framing on the whole camera too: the background follows a little, at its parallax — depth, not a
      // flat card sliding over a painted ground
      state.zoom *= 1 + f.z * REFRAME.world;
      state.x -= f.x * REFRAME.world;
      state.y -= f.y * REFRAME.world;
    }
    state.hx = (state.hx || 0) + f.x;
    state.hy = (state.hy || 0) + f.y;
    return state;
  }
  /** The content's kick on the accent words at scene-local t: a share of zoom (0 when none) — a plain swell, no swing. */
  function kickAt(p, t) {
    if (!p.words.length || !p.reframe) return 0;
    let b = 0;
    for (const w of p.words) b += bump(t - (w.t - ACCENT.lead), false);
    return b ? ACCENT.kick * p.accent * b : 0;
  }
  /** A settled picture's accent at S.t: { s, dy } or null (pure). */
  function accentAt(S, size, n, T0) {
    const p = planOf(S.i);
    if (!p || !p.words.length || !(size >= ACCENT.minSize)) return null;
    const t = S.t;
    let b = 0;
    for (const w of p.words) {
      if (num(T0) && w.t < T0 + 0.3) continue; // the picture was still landing (T0: when it settled, scene-local)
      const tau = t - (w.t - ACCENT.lead) - (n || 0) * 0.06;
      if (tau > 0 && tau < 1.4) b += bump(tau, p.overshoot);
    }
    if (!b) return null;
    const a = p.accent;
    return { s: 1 + ACCENT.swell * a * b, dy: -ACCENT.lift * a * size * Math.max(0, b) };
  }
  /** blocks.js's life.fn: ambient's idle (when the style has one) and the accent on top. */
  function lifeFn(S, size, n, T0) {
    const base = ambientFn ? ambientFn(S, size, n, T0) : null,
      a = accentAt(S, size, n, T0);
    if (!a) return base;
    const out = base ? { dy: base.dy, s: base.s, rot: base.rot } : { dy: 0, s: 1, rot: 0 };
    out.s *= a.s;
    out.dy += a.dy;
    return out;
  }
  lifeFn.life = true;

  const api = { planOf, kickAt, phraseStarts, accentWords, framings, framingAt, bump, settings, REFRAME, ACCENT, STYLES };
  const def = R.extend({
    id: 'life',
    order: 14,
    about:
      "secondary motion that keeps a settled 2D block scene alive, directed by the narration — `life: 'auto'` (next to `scenes`, or on a scene; `false` turns it off): the content re-frames a step on each new phrase (the camera's hand: the background holds still) and the scene's hero pictures swell on the words the voice leans on; `life: { reframe, accent }` scales a part (0…2)",
    keys: { scene: ['life'], video: ['life'] },
    boot(e) {
      PLANS = [];
      env.video = e.video;
      env.loop = !!(e.meta && e.meta.loop === 'on');
      env.voice = null;
      // a re-boot (another video on the same page) starts clean
      if (R.camera && R.camera.modify) R.camera.modify('life', null);
      if (R.blocks && R.blocks.life && R.blocks.life.fn && R.blocks.life.fn.life) R.blocks.life.fn = ambientFn;
      const v = e.video || {};
      env.on = asks(v.life) || (Array.isArray(v.scenes) && v.scenes.some(s => plain(s) && asks(s.life)));
      if (!env.on) return; // no life written: nothing is installed, the video renders as it always has
      if (R.camera && R.camera.modify) R.camera.modify('life', cameraMod);
      if (R.blocks && R.blocks.life) {
        ambientFn = R.blocks.life.fn;
        R.blocks.life.fn = lifeFn;
      }
    },
    validate(video) {
      const problems = [];
      const check = (v, where) => {
        if (v == null || v === true || v === false || v === 'auto') return;
        if (!plain(v)) return problems.push(`${where}: life is 'auto' (or true), false, or { reframe, accent } — got ${quote(v)}`);
        for (const k of Object.keys(v)) if (!KEYS.includes(k)) problems.push(`${where}: unknown life key ${quote(k)} (have: ${KEYS.join(', ')})`);
        for (const k of KEYS)
          if (v[k] != null && typeof v[k] !== 'boolean' && !(num(v[k]) && v[k] >= 0 && v[k] <= 2)) problems.push(`${where}: life.${k} is 0…2 (1: as designed; 0 or false: none) — got ${quote(v[k])}`);
      };
      check(video.life, 'video');
      (video.scenes || []).forEach((sc, i) => plain(sc) && check(sc.life, `scene ${i + 1}`));
      return problems;
    },
    catalog: [
      {
        title: "Life (`life: 'auto'` next to `scenes` or on a scene; `life: { reframe, accent }` scales a part 0…2; `false` turns it off)",
        columns: ['part', 'when', 'what it does'],
        rows: [
          ['reframe', 'each new phrase of the say (a pause of 0.18 s or a clause’s end), from 1.1 s to 0.6 s before the end; every 2.4 s without narration', 'the content sets off to a new framing and slows into it until the next phrase (at most 2.2 s) — 1–5 % in or out by turns and ≈ 1.6 % of the width to one side, the next phrase the other — on the camera’s hand, the background following at 40 %; the first framing is the authored one, and under //@loop on the last step returns to it'],
          ['accent', 'the words the voice leans on: *starred*, then stressed, then long content words — 1.2 s apart, from 0.6 s to 0.4 s before the end', 'the content kicks 3 % closer and dies back; every settled hero picture (a figure, a comparison’s two, a counter’s icon, a zoom’s source) swells ≈ 5 % and lifts on the word, then settles — with the motion signature’s overshoot, or as a plain swell'],
        ],
      },
    ],
  });
  for (const k of Object.keys(api)) if (!(k in def)) def[k] = api[k];
  R.life = def;
})(typeof window !== 'undefined' ? window : globalThis);
