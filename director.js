/*!
 * director.js — Reel narrative pacing
 * ─────────────────────────────────────────────────────────────────────────────
 * Turns a topic into a 10-beat arc so a video feels directed, not assembled:
 *
 *   1 hook · 2 curiosity build · 3–6 explanation (set-up, mechanism, proof,
 *   consequence) · 7 surprise turn · 8 reframe · 9 emotional payoff · 10 closer
 *
 * Every beat carries its scene index and time window, an emotional intensity,
 * a suggested sound-effect density, a music mood shift and stinger, title and
 * transition pacing, a narration word budget, and a one-line brief of what the
 * scene has to achieve. The engine reads the plan for pacing; the sound engine
 * reads it for mood, filter brightness, arpeggio density and auto sound design.
 *
 * Browser:  Reel.director.plan(topic, overrides)
 * Shell:    node director.js "How does a seed know which way is up?"
 */
(function (root) {
  'use strict';
  const Reel = (root.Reel = root.Reel || {});
  const SCENES = 10,
    SCENE_DUR = 8,
    WORDS_PER_SECOND = 2.5;
  const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
  const smooth = k => k * k * (3 - 2 * k);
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
   * sfx is the suggested number of sound accents in the scene; mood (when set)
   * shifts the music for that scene; `fx` are the accent roles that suit it.
   */
  const ARC = [
    {
      id: 'hook',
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
      label: 'Curiosity build',
      intensity: 0.5,
      sfx: 4,
      fx: ['click', 'pop', 'boing'],
      brief: 'Widen the gap. Show what is strange, missing or contradictory — promise an answer, do not give it yet.',
    },
    {
      id: 'explain-setup',
      label: 'Explanation · set-up',
      intensity: 0.42,
      sfx: 3,
      fx: ['plop', 'pop', 'click'],
      brief: 'The first plain fact. Name the thing and show it clearly, with nothing else competing for the eye.',
    },
    {
      id: 'explain-mechanism',
      label: 'Explanation · mechanism',
      intensity: 0.5,
      sfx: 4,
      fx: ['pop', 'plop', 'whoosh'],
      brief: 'How it works: the single mechanism, one moving part at a time. Let the animation do the explaining.',
    },
    {
      id: 'explain-proof',
      label: 'Explanation · proof',
      intensity: 0.57,
      sfx: 4,
      fx: ['click', 'chime', 'pop'],
      brief: 'Show it happening. A demonstration, an example or a piece of evidence the viewer can see for themselves.',
    },
    {
      id: 'explain-consequence',
      label: 'Explanation · consequence',
      intensity: 0.66,
      sfx: 4,
      fx: ['pop', 'whoosh', 'chime'],
      brief: 'What that causes. The pieces click together and the energy climbs toward the turn.',
    },
    {
      id: 'turn',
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
      label: 'Reframe',
      intensity: 0.6,
      sfx: 3,
      fx: ['chime', 'sparkle', 'pop'],
      brief: 'Resolve the surprise into a deeper understanding of “{topic}”. The viewer should feel smarter than a minute ago.',
    },
    {
      id: 'payoff',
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

  /**
   * Build the 10-beat plan for a topic.
   *   overrides  optional: an array of 10 partial beats (null to keep the
   *              default), or an object keyed by scene index or beat id, e.g.
   *              { 6: { mood: 'dreamy' }, closer: { intensity: 0.6 } }
   */
  function plan(topic, overrides, opts = {}) {
    const t = String(topic || 'this idea').replace(/[?!.]+$/, ''),
      ov = overrides || {};
    if (Array.isArray(ov) && ov.length !== SCENES) throw new Error(`beats override must list exactly ${SCENES} beats (got ${ov.length})`);
    const beats = ARC.map((a, i) => {
      const o = (Array.isArray(ov) ? ov[i] : ov[i] || ov[a.id]) || {};
      const b = Object.assign({}, a, o),
        mood = b.mood || (b.music && b.music.mood) || null;
      return {
        i,
        id: b.id,
        label: b.label,
        t0: i * SCENE_DUR,
        t1: (i + 1) * SCENE_DUR,
        intensity: clamp(+b.intensity),
        sfxDensity: Math.max(0, Math.round(b.sfx)),
        fx: b.fx,
        music: { mood, brightness: clamp(0.35 + b.intensity * 0.65), arp: clamp(0.3 + b.intensity * 0.7) },
        stinger: b.stinger || null,
        title: b.title || null,
        transition: b.transition || null,
        words: Math.round((SCENE_DUR - 1.6) * WORDS_PER_SECOND * (1.08 - b.intensity * 0.28)), // busier beats get fewer words
        brief: String(b.brief).replace(/\{topic\}/g, t),
      };
    });
    beats.topic = t; // without closing punctuation, so it can sit inside a sentence
    beats.title = String(topic || t).trim();
    beats.seed = opts.seed == null ? hash(t) : opts.seed;
    return beats;
  }

  /** Continuous intensity at any time T (seconds): eases between beat centres. */
  function intensity(beats, T) {
    const x = clamp(T / SCENE_DUR - 0.5, 0, SCENES - 1),
      i = Math.min(SCENES - 2, Math.floor(x)),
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
      sig = palette.signature || [],
      out = [];
    for (const b of beats) {
      const slots = [];
      for (let t = 1.4; t < SCENE_DUR - 0.6; t += grid) slots.push(Math.round(t / grid) * grid);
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
    return out.sort((a, b) => a.t - b.t);
  }

  /** The plan as a storyboard brief (markdown) — a starting point for writing a scene file. */
  function brief(beats) {
    const bar = v => '█'.repeat(Math.round(v * 10)).padEnd(10, '░');
    return [`# ${beats.title || beats.topic}`, '', '| # | time | beat | energy | words | sound | music |', '|---|---|---|---|---|---|---|']
      .concat(
        beats.map(
          b =>
            `| ${b.i + 1} | ${b.t0}–${b.t1}s | ${b.label} | ${bar(b.intensity)} | ≤ ${b.words} | ${b.sfxDensity} accents${b.stinger ? ' + ' + b.stinger : ''} | ${b.music.mood || '—'} |`,
        ),
      )
      .concat('', ...beats.map(b => `${b.i + 1}. **${b.label}** — ${b.brief}`))
      .join('\n');
  }

  Reel.director = { ARC, plan, intensity, suggestSfx, brief, SCENES, SCENE_DUR };

  // Shell use: print the brief for a topic.
  if (typeof module !== 'undefined' && typeof require !== 'undefined' && require.main === module) {
    const topic =
      process.argv
        .slice(2)
        .filter(a => a !== '--json')
        .join(' ') || 'How does a seed know which way is up?';
    const p = plan(topic);
    console.log(process.argv.includes('--json') ? JSON.stringify(p, null, 2) : brief(p));
  }
})(typeof window !== 'undefined' ? window : globalThis);
