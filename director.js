/*!
 * director.js — Reel narrative pacing
 * ─────────────────────────────────────────────────────────────────────────────
 * Turns a topic into a beat-per-scene arc so a video feels directed, not
 * assembled. With the default ten scenes:
 *
 *   1 hook · 2 curiosity build · 3–6 explanation (set-up, mechanism, proof,
 *   consequence) · 7 surprise turn · 8 reframe · 9 emotional payoff · 10 closer
 *
 * Other scene counts (//@scenes) keep the same shape: the explanation run grows
 * or shrinks, and the hook, turn, payoff and closer always keep their places.
 *
 * Every beat carries its scene index and time window, an emotional intensity,
 * a suggested sound-effect density, a music mood shift and stinger, title and
 * transition pacing, a narration word budget, and a one-line brief of what the
 * scene has to achieve. The engine reads the plan for pacing; the sound engine
 * reads it for mood, filter brightness, arpeggio density and auto sound design.
 *
 * Browser:  Reel.director.plan(topic, overrides)
 * Shell:    node director.js "How does a seed know which way is up?"
 *           node director.js "Why do cats purr?" --scenes 9 --scene-duration 70/9
 */
(function (root) {
  'use strict';
  const Reel = (root.Reel = root.Reel || {});
  const WORDS_PER_SECOND = 2.5;
  /** Scene count and seconds per scene: an explicit option, else the engine's format, else 10 × 8 s. */
  const formatOf = o => ({
    n: Math.max(1, Math.round(+(o && o.scenes) || Reel.SCENES || 10)),
    dur: +(o && o.sceneDuration) > 0 ? +o.sceneDuration : Reel.SCENE_DUR || 8,
  });
  const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
  const smooth = k => k * k * (3 - 2 * k);
  // A short beat (under 3.5 s) keeps a proportional share of the time a scene spends arriving and leaving; 1 otherwise.
  // The engine's own rule when it is loaded (Reel.shortScale), repeated here so the module also runs without the engine.
  const shortScale = len => (Reel.shortScale ? Reel.shortScale(len) : len >= 3.5 ? 1 : Math.max(0, len) / 3.5);
  // Self-contained seeded generator so the module also runs without the engine.
  function rngOf(seed) {
    if (Reel.rng) return Reel.rng(seed);
    let s = seed >>> 0;
    const r = () => {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    r.pick = a => a[Math.floor(r() * a.length)];
    r.range = (a, b) => a + (b - a) * r();
    return r;
  }
  const hash = s => {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
    return h >>> 0;
  };

  /**
   * The default arc. intensity 0..1 is the emotional energy of the beat;
   * sfx is the suggested number of sound accents in the scene; `hold` is the
   * beat's share of the talking (1 = an average scene: the hook and the turn
   * are short beats, the mechanism and the payoff hold longest — so a scaffold's
   * scene lengths vary, never all one length, never only growing); mood (when set)
   * shifts the music for that scene; `fx` are the accent roles that suit it.
   */
  const ARC = [
    {
      id: 'hook',
      hold: 0.6,
      label: 'Hook',
      intensity: 0.74,
      sfx: 5,
      stinger: 'rise',
      title: { at: 0.45 },
      fx: ['pop', 'chime', 'whoosh'],
      brief: 'Open on the question or image that makes “{topic}” impossible to scroll past. One idea, big type, motion inside the first second.',
    },
    {
      id: 'curiosity',
      hold: 1.0,
      label: 'Curiosity build',
      intensity: 0.5,
      sfx: 4,
      fx: ['click', 'pop', 'boing'],
      brief: 'Widen the gap. Show what is strange, missing or contradictory — promise an answer, do not give it yet.',
    },
    {
      id: 'explain-setup',
      hold: 0.9,
      label: 'Explanation · set-up',
      intensity: 0.42,
      sfx: 3,
      fx: ['plop', 'pop', 'click'],
      brief: 'The first plain fact. Name the thing and show it clearly, with nothing else competing for the eye.',
    },
    {
      id: 'explain-mechanism',
      hold: 1.35,
      label: 'Explanation · mechanism',
      intensity: 0.5,
      sfx: 4,
      fx: ['pop', 'plop', 'whoosh'],
      brief: 'How it works: the single mechanism, one moving part at a time. Let the animation do the explaining.',
    },
    {
      id: 'explain-proof',
      hold: 1.1,
      label: 'Explanation · proof',
      intensity: 0.57,
      sfx: 4,
      fx: ['click', 'chime', 'pop'],
      brief: 'Show it happening. A demonstration, an example or a piece of evidence the viewer can see for themselves.',
    },
    {
      id: 'explain-consequence',
      hold: 0.85,
      label: 'Explanation · consequence',
      intensity: 0.66,
      sfx: 4,
      fx: ['pop', 'whoosh', 'chime'],
      brief: 'What that causes. The pieces click together and the energy climbs toward the turn.',
    },
    {
      id: 'turn',
      hold: 0.55,
      label: 'Surprise turn',
      intensity: 0.96,
      sfx: 6,
      mood: 'tense',
      stinger: 'hit',
      title: { at: 0.75 },
      transition: { duration: 0.8 },
      fx: ['thud', 'rumble', 'zap', 'sparkle'],
      brief: 'Break the pattern: the exception, the twist, the “but”. Change the palette, the sound and the pace all at once.',
    },
    {
      id: 'reframe',
      hold: 1.05,
      label: 'Reframe',
      intensity: 0.6,
      sfx: 3,
      fx: ['chime', 'sparkle', 'pop'],
      brief: 'Resolve the surprise into a deeper understanding of “{topic}”. The viewer should feel smarter than a minute ago.',
    },
    {
      id: 'payoff',
      hold: 1.4,
      label: 'Emotional payoff',
      intensity: 0.86,
      sfx: 4,
      mood: 'wonder',
      stinger: 'bloom',
      fx: ['sparkle', 'chime', 'whoosh'],
      brief: 'Zoom out. Why this matters to a person, in the warmest and widest image of the video.',
    },
    {
      id: 'closer',
      hold: 0.65,
      label: 'Memorable closer',
      intensity: 0.44,
      sfx: 2,
      mood: 'calm',
      stinger: 'resolve',
      title: { at: 0.9, stagger: 0.16 },
      transition: { duration: 1.3 },
      fx: ['chime', 'sparkle'],
      brief: 'One line worth repeating. Call back to the hook, then let it be still.',
    },
  ];

  /** Explanation beats that only appear when a video has more than ten scenes. */
  const MORE = {
    example: {
      id: 'explain-example',
      hold: 1.15,
      label: 'Explanation · example',
      sfx: 4,
      fx: ['pop', 'click', 'plop'],
      brief: 'One concrete example. Turn the idea into something the viewer can picture in their own day.',
    },
    detail: {
      id: 'explain-detail',
      hold: 0.8,
      label: 'Explanation · detail',
      sfx: 3,
      fx: ['click', 'pop', 'chime'],
      brief: 'One level deeper. Add the single detail that makes the mechanism feel complete — and only that one.',
    },
  };
  // Which explanation beats a run of k scenes uses, in story order.
  const RUNS = [
    [],
    ['mechanism'],
    ['setup', 'mechanism'],
    ['setup', 'mechanism', 'consequence'],
    ['setup', 'mechanism', 'proof', 'consequence'],
    ['setup', 'mechanism', 'example', 'proof', 'consequence'],
    ['setup', 'mechanism', 'example', 'proof', 'detail', 'consequence'],
  ];
  const CLIMB = [0.42, 0.5, 0.57, 0.66]; // the explanation's energy, set-up → consequence

  /**
   * The arc for n scenes. Ten scenes give ARC exactly. Fewer keep the roles a
   * story cannot lose — hook, turn, payoff, closer — and shorten the
   * explanation; more lengthen it. However long the explanation is, its energy
   * climbs along the same curve toward the turn.
   */
  function arc(n) {
    const core = id => ARC.find(a => a.id === id),
      open = n >= 6 ? ['hook', 'curiosity'] : ['hook'],
      close =
        n >= 9
          ? ['turn', 'reframe', 'payoff', 'closer']
          : n >= 5
            ? ['turn', 'payoff', 'closer']
            : n === 4
              ? ['payoff', 'closer']
              : n >= 2
                ? ['closer']
                : [],
      k = Math.max(0, n - open.length - close.length),
      run = RUNS[Math.min(k, RUNS.length - 1)].slice();
    while (run.length < k) run.splice(run.length - 1, 0, 'detail'); // every further scene goes one level deeper before the consequence
    let details = 0;
    const middle = run.map((name, j) => {
      const base = MORE[name] || core('explain-' + name),
        x = k > 1 ? (j * (CLIMB.length - 1)) / (k - 1) : 1,
        lo = Math.min(CLIMB.length - 1, Math.floor(x)),
        hi = Math.min(CLIMB.length - 1, lo + 1),
        beat = Object.assign({}, base, { intensity: x === lo ? CLIMB[lo] : +(CLIMB[lo] + (CLIMB[hi] - CLIMB[lo]) * (x - lo)).toFixed(3) });
      if (name === 'detail' && ++details > 1) {
        beat.id += '-' + details;
        beat.label += ' ' + details;
      }
      return beat;
    });
    return open.map(core).concat(middle, close.map(core));
  }

  /**
   * Build the plan for a topic: one beat per scene.
   *   overrides  optional: an array with one partial beat per scene (null to
   *              keep the default), or an object keyed by scene index or beat
   *              id, e.g. { 6: { mood: 'dreamy' }, closer: { intensity: 0.6 } }
   *   opts       { seed, scenes, sceneDuration } — the format defaults to the
   *              engine's (//@scenes, //@sceneDuration), else 10 × 8 s
   */
  function plan(topic, overrides, opts = {}) {
    // opts.durations: one length per scene (narration-driven timing). Without it every scene lasts sceneDuration.
    const DURS = Array.isArray(opts.durations) && opts.durations.length ? opts.durations.map(Number) : null,
      { n: SCENES, dur: SCENE_DUR } = formatOf(DURS ? Object.assign({}, opts, { scenes: DURS.length }) : opts),
      STARTS = DURS ? DURS.reduce((a, d, i) => (a.push(a[i] + d), a), [0]) : null,
      t = String(topic || 'this idea').replace(/[?!.]+$/, ''),
      ov = overrides || {};
    if (Array.isArray(ov) && ov.length !== SCENES) throw new Error(`beats override must list exactly ${SCENES} beats (got ${ov.length})`);
    const roles = arc(SCENES),
      // the word budgets follow each beat's `hold` (normalised: the video says as much as before) — on the uniform grid only:
      // a narrated video's lengths are already its own
      holdOf = a => (a.hold > 0 ? a.hold : 1),
      meanHold = roles.reduce((s, a) => s + holdOf(a), 0) / roles.length;
    const beats = roles.map((a, i) => {
      const o = (Array.isArray(ov) ? ov[i] : ov[i] || ov[a.id]) || {};
      const b = Object.assign({}, a, o),
        mood = b.mood || (b.music && b.music.mood) || null,
        len = DURS ? DURS[i] : SCENE_DUR;
      return {
        i,
        id: b.id,
        label: b.label,
        t0: STARTS ? STARTS[i] : i * SCENE_DUR,
        t1: STARTS ? STARTS[i + 1] : (i + 1) * SCENE_DUR,
        intensity: clamp(+b.intensity),
        sfxDensity: Math.max(0, Math.round(b.sfx)),
        fx: b.fx,
        music: { mood, brightness: clamp(0.35 + b.intensity * 0.65), arp: clamp(0.3 + b.intensity * 0.7) },
        stinger: b.stinger || null,
        title: b.title || null,
        transition: b.transition || null,
        // busier beats get fewer words; 1.6 s of a full-length scene is lead and tail — a short beat keeps its share, and always a word
        words: Math.max(1, Math.round((len - 1.6 * shortScale(len)) * WORDS_PER_SECOND * (1.08 - b.intensity * 0.28) * (DURS ? 1 : holdOf(b) / meanHold))),
        brief: String(b.brief).replace(/\{topic\}/g, t),
      };
    });
    beats.topic = t; // without closing punctuation, so it can sit inside a sentence
    beats.title = String(topic || t).trim();
    beats.seed = opts.seed == null ? hash(t) : opts.seed;
    beats.sceneDuration = SCENE_DUR;
    beats.durations = DURS; // null on the uniform grid
    return beats;
  }

  /** Continuous intensity at any time T (seconds): eases between beat centres. */
  function intensity(beats, T) {
    const n = beats.length,
      dur = beats.sceneDuration || formatOf().dur;
    if (n < 2) return n ? beats[0].intensity : 0.5;
    let pos = T / dur - 0.5;
    if (beats.durations) {
      // scenes of different lengths: ease between the beat centres, wherever they fall
      const mid = b => (b.t0 + b.t1) / 2;
      let j = 0;
      while (j < n - 2 && T >= mid(beats[j + 1])) j++;
      pos = j + (T - mid(beats[j])) / (mid(beats[j + 1]) - mid(beats[j]));
    }
    const x = clamp(pos, 0, n - 1),
      i = Math.min(n - 2, Math.floor(x)),
      k = smooth(x - i);
    return beats[i].intensity + (beats[i + 1].intensity - beats[i].intensity) * k;
  }

  /**
   * Auto sound design for scene files that declare no sfx: accents land on the
   * musical beat grid, at each beat's suggested density, using the roles that
   * suit the beat plus the style's own signature sounds. A riser runs into the
   * turn. Seeded — the same plan always yields the same sound.
   */
  function suggestSfx(beats, palette = {}, opts = {}) {
    const r = rngOf((opts.seed || 1) ^ 0x51f15e),
      grid = opts.beat || 0.5,
      dur = beats.sceneDuration || formatOf().dur,
      sig = palette.signature || [],
      out = [];
    for (const b of beats) {
      const slots = [],
        len = beats.durations ? b.t1 - b.t0 : dur,
        k = shortScale(len); // a short beat keeps its accents clear of the cut in proportion (× 1 for a full-length scene)
      for (let t = 1.4 * k; t < len - 0.6 * k; t += grid) slots.push(Math.round(t / grid) * grid);
      const pool = (b.fx || ['pop']).concat(sig.slice(0, 2));
      for (let n = 0; n < b.sfxDensity && slots.length; n++) {
        const at = slots.splice(Math.floor(r() * slots.length), 1)[0];
        out.push({
          t: b.t0 + at,
          fx: n === 0 && sig.length ? sig[0] : r.pick(pool),
          gain: 0.35 + 0.35 * b.intensity * r.range(0.7, 1),
          pitch: r.range(0.9, 1.3),
          pan: r.range(-0.5, 0.5),
        });
      }
      if (b.id === 'turn' && b.i > 0) out.push({ t: b.t0 - 1.12, fx: 'riser', gain: 0.6 }, { t: b.t0 + 0.02, fx: 'thud', gain: 0.9, pitch: 0.7 });
    }
    // A cut that moves the pictures (push, slide, match, morph) carries its own sound — a whoosh, on top of the style's sound
    // for every cut: Reel.transitions[type].sfx. Read off the scene's own `transition` (no style's default cut moves the
    // pictures), not off the drawn cut: the build's node probe composes this same list without made scenes, and the
    // soundtrack an audio analysis was measured on (its audioSignature) must be the one the page plays. No random draw:
    // the accents above stay exactly where they were.
    const T = Reel.transitions || {},
      list = Reel._video && Array.isArray(Reel._video.scenes) ? Reel._video.scenes : [];
    for (const b of beats) {
      const own = b.i > 0 && list[b.i] && typeof list[b.i] === 'object' ? list[b.i].transition : null,
        type = own && typeof own === 'object' ? own.type : null,
        fx = type && type !== 'cut' && T[type] && T[type].sfx;
      if (fx && fx.fx !== (palette.transition && palette.transition.fx)) out.push(Object.assign({ t: b.t0 + 0.02, pan: b.i % 2 ? -0.3 : 0.3 }, fx));
    }
    return out.sort((a, b) => a.t - b.t);
  }

  /** The plan as a storyboard brief (markdown) — a starting point for writing a scene file. */
  function brief(beats) {
    const bar = v => '█'.repeat(Math.round(v * 10)).padEnd(10, '░'),
      sec = v => +v.toFixed(1);
    return [`# ${beats.title || beats.topic}`, '', '| # | time | beat | energy | words | sound | music |', '|---|---|---|---|---|---|---|']
      .concat(
        beats.map(
          b =>
            `| ${b.i + 1} | ${sec(b.t0)}–${sec(b.t1)}s | ${b.label} | ${bar(b.intensity)} | ≤ ${b.words} | ${b.sfxDensity} accents${b.stinger ? ' + ' + b.stinger : ''} | ${b.music.mood || '—'} |`,
        ),
      )
      .concat('', ...beats.map(b => `${b.i + 1}. **${b.label}** — ${b.brief}`))
      .join('\n');
  }

  Reel.director = { ARC, arc, plan, intensity, suggestSfx, brief, SCENES: formatOf().n, SCENE_DUR: formatOf().dur };

  // Shell use: print the brief for a topic.  [--scenes N] [--scene-duration S | a/b] [--json]
  if (typeof module !== 'undefined' && typeof require !== 'undefined' && require.main === module) {
    const args = process.argv.slice(2),
      opts = {},
      words = [];
    let json = false;
    for (let i = 0; i < args.length; i++) {
      if (args[i] === '--json') json = true;
      else if (args[i] === '--scenes') opts.scenes = +args[++i];
      else if (args[i] === '--scene-duration' || args[i] === '--sceneDuration') {
        const [a, b] = String(args[++i]).split('/');
        opts.sceneDuration = b ? +a / +b : +a;
      } else words.push(args[i]);
    }
    if ((opts.scenes != null && !(opts.scenes >= 1)) || (opts.sceneDuration != null && !(opts.sceneDuration > 0))) {
      console.error('usage: node director.js "topic" [--scenes N] [--scene-duration seconds or a/b] [--json]');
      process.exit(2);
    }
    const p = plan(words.join(' ') || 'How does a seed know which way is up?', null, opts);
    console.log(json ? JSON.stringify(p, null, 2) : brief(p));
  }
})(typeof window !== 'undefined' ? window : globalThis);
