/*!
 * modules/mic.js — where the voice is: the proximity of a close mic, the speaker's place on screen, a voice's colour
 * ─────────────────────────────────────────────────────────────────────────────
 * The narration is one take, the same in every scene. These keys let it sound like the shot it is heard in — processed
 * here, sample by sample in JavaScript, before audio.js plays it (Reel.mic.process: pure, the same samples everywhere):
 *
 *   mic: 'auto'            (a scene, or the video for every scene)
 *     proximity   a close mic's proximity effect: a gentle low shelf (+5 dB at 200 Hz at 1) when the realistic camera
 *                 frames a person's face (camera size close · macro · portrait · headshot)
 *     place       the voice panned where its speaker stands: on a realistic shot of two or more subjects, the one who
 *                 speaks (options.lips: true) by their place in the line-up — a small pan (at most ±0.45, equal power, so
 *                 the mono sum keeps its level). Video-level 'auto' places only those shots; a scene that writes `mic`
 *                 itself is placed on any shot (one subject: the centre) and, in a 2D style, by its actor's x
 *   mic: { proximity: 'auto' | 0…1 | false, place: 'auto' | −1…1 (the speaker's screen x) | false }
 *   mic: false             nothing (a scene's own wins over the video's)
 *   voiceColor: 'inside' | 'tape'   a recipe for the voice (a scene, or the video for every scene):
 *     inside      your voice as you hear it inside your head: more low end (the bone carries the lows), the highs softened,
 *                 a little room
 *     tape        your voice on a recording: band-limited (300 Hz – 3.4 kHz), a slight saturation, the wow of a tape
 * A processed scene crossfades into its neighbours over 40 ms at the cut, its loudness is matched to the take's own (a
 * colour; the proximity keeps its warmth) and its peak never rises above the take's (never clipping). A scene without
 * these keys plays the take's own samples, and a video without them sounds exactly as before.
 */
(function (root) {
  'use strict';
  const R = root.Reel;
  if (!R || !R.extend) return;

  const COLORS = {
      inside: { about: 'your voice inside your head: more low end (the bone carries the lows), the highs softened, a little room' },
      tape: { about: 'your voice on a recording: band-limited 300 Hz – 3.4 kHz, a slight saturation, the wow of a tape' },
    },
    MIC_KEYS = ['proximity', 'place'],
    PEOPLE = ['man', 'woman', 'elder', 'child', 'face'],
    FACE = ['close', 'macro', 'portrait', 'headshot'],
    PROPS = ['star', 'orb'],
    PROX_DB = 5, // the low shelf at proximity 1
    PROX_F = 200,
    PAN = 0.45, // the pan at the frame's edge (place ±1)
    FILL = 0.75, // a line-up's share of the frame width (the camera frames the cast with a margin)
    XF = 0.04, // the crossfade at a processed scene's edges (s)
    PRE = 0.3, // the filters run in this long before a scene (s)
    CEIL = Math.pow(10, -1 / 20); // the pan's ceiling: −1 dBFS
  const quote = v => (typeof v === 'string' ? `'${v}'` : JSON.stringify(v)),
    num = v => typeof v === 'number' && isFinite(v),
    isObj = v => v && typeof v === 'object' && !Array.isArray(v),
    clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const near = (k, names) => {
    const n = R.synth && R.synth.near ? R.synth.near(k, names) : null;
    return n ? ` — did you mean '${n[0]}'?` : '';
  };

  /** A `mic` value → { proximity, place } ('auto' | number | 0 / null) or null (nothing), problems through `bad`. */
  function readMic(v, where, bad) {
    if (v == null || v === false) return null;
    if (v === 'auto') return { proximity: 'auto', place: 'auto' };
    if (!isObj(v)) {
      bad(`${where}: 'auto', false or { proximity, place } — got ${quote(v)}${typeof v === 'string' ? near(v, ['auto']) : ''}`);
      return null;
    }
    for (const k of Object.keys(v)) if (!MIC_KEYS.includes(k)) bad(`${where}: no key '${k}'${near(k, MIC_KEYS)} (it takes ${MIC_KEYS.join(', ')})`);
    const out = { proximity: 0, place: null };
    if (v.proximity != null && v.proximity !== false) {
      if (v.proximity === 'auto' || (num(v.proximity) && v.proximity >= 0 && v.proximity <= 1)) out.proximity = v.proximity;
      else bad(`${where}.proximity: 'auto' (from the camera size), 0…1 (+${PROX_DB} dB of low shelf at 1) or false — got ${quote(v.proximity)}`);
    }
    if (v.place != null && v.place !== false) {
      if (v.place === 'auto' || (num(v.place) && v.place >= -1 && v.place <= 1)) out.place = v.place;
      else bad(`${where}.place: 'auto' (where the speaker stands), the speaker's screen x −1 (left) … 1 (right), or false — got ${quote(v.place)}`);
    }
    return out;
  }
  /** A `voiceColor` value → 'inside' | 'tape' | null. */
  function readColor(v, where, bad) {
    if (v == null || v === false) return null;
    if (typeof v === 'string' && COLORS[v]) return v;
    bad(`${where}: ${Object.keys(COLORS).map(quote).join(' or ')} (or false) — got ${quote(v)}${typeof v === 'string' ? near(v, Object.keys(COLORS)) : ''}`);
    return null;
  }

  /** Does the video use any of these keys? */
  const wants = v =>
    !!v && (v.mic != null || v.voiceColor != null || (Array.isArray(v.scenes) && v.scenes.some(s => isObj(s) && (s.mic != null || s.voiceColor != null))) || placed(v));
  /** A dialogue whose members have a place (modules/voice.js: `voices: { guest: { place: 0.6 } }`): each voice is panned there. */
  const placed = v => !!(R.voice && isObj(v.voices) && Object.keys(v.voices).some(k => isObj(v.voices[k]) && num(v.voices[k].place) && v.voices[k].place));

  /** A realistic scene's shot as an object (a sentence through Reel.real.parse), or null. */
  function shotOf(sc, real) {
    const raw = sc && sc.shot;
    if (!raw) return null;
    if (typeof raw !== 'string') return raw;
    try {
      return real && real.parse ? real.parse(raw).shot || null : null;
    } catch (e) {
      return null;
    }
  }
  /**
   * Where the subjects of a realistic shot stand, as styles/realistic.js lines them up: side by side as far apart as their
   * widths need (a subject's `at` wins), the camera centred on the cast (props aside). → { subjects: [{ object, x, person,
   * lips, prop }], cx, half, lead, speaker, size, angle } — `lib` the subject library (Reel.real.subjects).
   */
  function lineup(d, lib) {
    const list = (d.subject == null ? [] : Array.isArray(d.subject) ? d.subject : [d.subject]).map(s => (typeof s === 'string' ? { object: s } : s || {})),
      tall = s => {
        const def = (lib || {})[s.object] || {};
        return (def.sizeOf ? def.sizeOf(s.options || {}) : def.height || 1.6) * (s.scale || 1) * (def.scale || 1);
      },
      widths = list.map(s => tall(s) * (((lib || {})[s.object] || {}).wide || 0.8)),
      gap = 0.12 * Math.max(0, ...list.map(tall)),
      span = widths.reduce((a, b) => a + b, 0) + gap * Math.max(0, widths.length - 1),
      lay = [];
    widths.reduce((x, w, i) => ((lay[i] = x + w / 2), x + w + gap), -span / 2);
    const subs = list.map((s, n) => ({
      object: s.object,
      x: Array.isArray(s.at) ? +s.at[0] : lay[n],
      w: widths[n],
      person: PEOPLE.includes(s.object),
      lips: !!(s.options && s.options.lips),
      prop: !!s.prop || PROPS.includes(s.object),
    }));
    const cast = subs.filter(s => !s.prop).length ? subs.filter(s => !s.prop) : subs.slice(0, 1),
      x0 = Math.min(...cast.map(s => s.x - s.w / 2)),
      x1 = Math.max(...cast.map(s => s.x + s.w / 2)),
      cam = typeof d.camera === 'string' ? { move: d.camera } : d.camera || {};
    return {
      subjects: subs,
      cast,
      cx: (x0 + x1) / 2,
      half: Math.max(1e-6, (x1 - x0) / 2),
      lead: cast[0] || null,
      speaker: cast.find(s => s.lips) || null,
      size: cam.size == null ? 'medium' : cam.size,
      angle: cam.angle,
    };
  }
  /** How much of a sideways place survives the camera's angle (0° front: all of it; a profile: little). */
  function angleK(a) {
    if (num(a)) return Math.cos((a * Math.PI) / 180);
    if (a === 'profile') return 0.2;
    if (a === '3/4' || a === '3/4 broad' || a === 'three-quarter') return 0.8;
    return 1;
  }
  const faceSize = size => [].concat(size).some(v => FACE.includes(v) || (num(v) && v >= 0.7));

  /**
   * The plan: per scene { i, t0, t1, proximity 0…1, pan, color, why } for the scenes these keys touch → { scenes, problems }
   * (scenes empty: nothing to do). ctx: { starts, D, real ({ subjects, parse }, the realistic library — or null), style }.
   */
  function plan(video, ctx = {}) {
    const out = { scenes: [], problems: [] },
      bad = p => out.problems.push(p);
    if (!wants(video)) return out;
    const vMic = readMic(video.mic, 'mic', bad),
      vColor = readColor(video.voiceColor, 'voiceColor', bad),
      starts = ctx.starts || [],
      real = ctx.real || null,
      realistic = ctx.style === 'realistic';
    (Array.isArray(video.scenes) ? video.scenes : []).forEach((sc, i) => {
      if (!isObj(sc)) return;
      const own = sc.mic != null,
        m = own ? readMic(sc.mic, `scene ${i + 1}: mic`, bad) : vMic,
        color = sc.voiceColor != null ? readColor(sc.voiceColor, `scene ${i + 1}: voiceColor`, bad) : vColor,
        why = {};
      let proximity = 0,
        place = 0;
      if (m) {
        const d = realistic ? shotOf(sc, real) : null,
          L = d ? lineup(d, real && real.subjects) : null;
        if (m.proximity === 'auto') {
          if (L && L.lead && L.lead.person && faceSize(L.size)) {
            proximity = 1;
            why.proximity = `a ${[].concat(L.size).join('→')} shot of a ${L.lead.object}`;
          }
        } else if (num(m.proximity) && m.proximity > 0) {
          proximity = m.proximity;
          why.proximity = 'written';
        }
        if (m.place === 'auto') {
          if (L && L.speaker && (own || L.cast.length >= 2)) {
            place = clamp(((L.speaker.x - L.cx) / L.half) * FILL * angleK(L.angle), -1, 1);
            why.place = `the ${L.speaker.object} (${L.cast.indexOf(L.speaker) + 1} of ${L.cast.length})`;
          } else if (!realistic && own && sc.actor && num(sc.actor.x)) {
            place = clamp((sc.actor.x - 540) / 540, -1, 1);
            why.place = `the actor at x ${sc.actor.x}`;
          }
        } else if (num(m.place)) {
          place = m.place;
          why.place = 'written';
        }
      }
      if (color) why.color = color;
      const pan = Math.round(clamp(PAN * place, -PAN, PAN) * 1e4) / 1e4;
      if (!(proximity > 0) && !pan && !color) return;
      out.scenes.push({ i, t0: starts[i], t1: starts[i + 1] == null ? ctx.D : starts[i + 1], proximity, pan, color, why });
    });
    // a dialogue (modules/voice.js): each member's voice where that member is placed — a scene, or a part of one; a scene
    // this plan already processes keeps what it has
    if (R.voice && R.voice.places)
      for (const p of R.voice.places(video, { starts, D: ctx.D, narration: ctx.narration, meta: ctx.meta })) {
        if (out.scenes.some(r => r.i === p.i && !r.who)) continue;
        const pan = Math.round(clamp(PAN * p.place, -PAN, PAN) * 1e4) / 1e4;
        if (pan) out.scenes.push({ i: p.i, t0: p.t0, t1: p.t1, proximity: 0, pan, color: null, who: p.who, why: { place: `${p.who}'s place` } });
      }
    return out;
  }

  // ── the DSP (Reel.synth buffers: { sr, channels: [Float32Array] }) ───────────────────────────────────────────────
  const S_ = () => R.synth;
  function rms(chs, a, b) {
    let s = 0,
      k = 0;
    for (const c of chs)
      for (let i = Math.max(0, a); i < Math.min(c.length, b); i++) {
        s += c[i] * c[i];
        k++;
      }
    return k ? Math.sqrt(s / k) : 0;
  }
  function peak(chs, a, b) {
    let m = 0;
    for (const c of chs) for (let i = Math.max(0, a); i < Math.min(c.length, b); i++) m = Math.max(m, Math.abs(c[i]));
    return m;
  }
  /** A tape's wow and flutter: a delay that wanders (4 ms ± 1.2 ms at 0.55 Hz, ± 0.2 ms at 6.3 Hz), read between samples. */
  function wow(b, t0) {
    const sr = b.sr,
      out = { sr, channels: [] };
    for (const x of b.channels) {
      const y = new Float32Array(x.length);
      for (let i = 0; i < x.length; i++) {
        const t = t0 + i / sr,
          d = (0.004 + 0.0012 * Math.sin(2 * Math.PI * 0.55 * t) + 0.0002 * Math.sin(2 * Math.PI * 6.3 * t + 1.1)) * sr,
          p = i - d,
          j = Math.floor(p),
          f = p - j;
        y[i] = (j >= 0 && j < x.length ? x[j] : 0) * (1 - f) + (j + 1 >= 0 && j + 1 < x.length ? x[j + 1] : 0) * f;
      }
      out.channels.push(y);
    }
    return out;
  }
  /** A soft saturation that keeps the segment's peak: p · tanh(D · x / p) / tanh(D). */
  function saturate(b, drive = 1.8) {
    const p = peak(b.channels, 0, Infinity) || 1,
      k = Math.tanh(drive);
    return { sr: b.sr, channels: b.channels.map(x => x.map(v => (p * Math.tanh((drive * v) / p)) / k)) };
  }
  /** One scene's chain on its segment: the proximity shelf, then the colour. `t0`: the segment's start on the take (s). */
  function chain(seg, r, t0) {
    const Y = S_();
    let y = seg;
    if (r.proximity > 0) y = Y.filter(y, { type: 'lowshelf', f: PROX_F, q: 0.7, gain: PROX_DB * r.proximity });
    if (r.color === 'inside') {
      y = Y.filter(y, { type: 'lowshelf', f: 300, q: 0.7, gain: 6 });
      y = Y.filter(y, { type: 'highshelf', f: 2600, q: 0.7, gain: -6 });
      const n = y.channels[0].length,
        wet = Y.room(y, { rt60: 0.3, damp: 0.7, wet: 0.14, predelay: 0.004 });
      y = { sr: wet.sr, channels: wet.channels.map(c => c.slice(0, n)) };
    } else if (r.color === 'tape') {
      y = wow(y, t0);
      for (const f of [['highpass', 320], ['highpass', 320], ['lowpass', 3400], ['lowpass', 3400]]) y = Y.filter(y, { type: f[0], f: f[1], q: 0.7071 });
      y = saturate(y);
    }
    return y;
  }
  /**
   * The take through the plan → a new buffer (stereo when a scene pans or rings in a room, else the take's channels).
   * `offset`: where the take starts on the video's timeline (s). Outside every planned scene the samples are the take's own.
   */
  function process(b, P, offset = 0) {
    const sr = b.sr,
      n = b.channels[0].length,
      list = ((P && P.scenes) || []).filter(r => r.proximity > 0 || r.pan || r.color),
      stereo = b.channels.length > 1 || list.some(r => r.pan || r.color === 'inside'),
      out = { sr, channels: [] };
    for (let c = 0; c < (stereo ? 2 : 1); c++) out.channels.push(b.channels[Math.min(c, b.channels.length - 1)].slice());
    const xf = Math.max(1, Math.round(XF * sr)),
      pre = Math.round(PRE * sr);
    for (const r of list) {
      const a = Math.round((r.t0 - offset) * sr),
        z = Math.round((r.t1 - offset) * sr);
      if (z <= 0 || a >= n || z <= a) continue;
      const s0 = Math.max(0, a - xf - pre),
        s1 = Math.min(n, z + xf),
        seg = { sr, channels: b.channels.map(c => c.slice(s0, s1)) };
      let y = chain(seg, r, s0 / sr + offset);
      const ia = a - s0,
        iz = z - s0;
      let k = 1;
      if (r.color) {
        const want = rms(seg.channels, ia, iz),
          got = rms(y.channels, ia, iz);
        if (want > 0 && got > 0) k = want / got; // a colour keeps the take's loudness
      }
      const th = ((r.pan + 1) * Math.PI) / 4,
        g = r.pan ? [Math.cos(th) * Math.SQRT2, Math.sin(th) * Math.SQRT2] : [1, 1],
        pr = peak(seg.channels, ia, iz),
        py = peak(y.channels, ia, iz) * k;
      if (py > pr && py > 0) k *= pr / py; // …and never rises above its peak
      const pg = Math.min(py, pr) * Math.max(g[0], g[1]),
        top = Math.max(pr, CEIL);
      if (pg > top) k *= top / pg; // the pan's louder side (equal power: up to +2.2 dB) stays under −1 dBFS, or the take's own peak
      const w = i => {
          const up = clamp((i - (a - xf / 2)) / xf, 0, 1),
            down = clamp((z + xf / 2 - i) / xf, 0, 1),
            u = Math.min(up, down);
          return u * u * (3 - 2 * u);
        };
      for (let i = Math.max(s0, Math.ceil(a - xf / 2)); i < Math.min(s1, Math.floor(z + xf / 2) + 1); i++) {
        const wi = w(i);
        if (wi <= 0) continue;
        for (let c = 0; c < out.channels.length; c++) {
          const raw = b.channels[Math.min(c, b.channels.length - 1)][i],
            v = y.channels[Math.min(c, y.channels.length - 1)][i - s0] * k * (stereo ? g[c] : 1);
          out.channels[c][i] += wi * (v - raw);
        }
      }
    }
    return out;
  }

  /** audio.js: the plan for the session (null when nothing is processed), from the engine's timing and the style. */
  function forVoice(video, env = {}) {
    if (!R.ext || !R.ext('mic') || !wants(video)) return null;
    const P = plan(video, {
      starts: env.STARTS || R.SCENE_STARTS,
      D: num(env.DURATION) ? env.DURATION : R.DURATION,
      real: env.real !== undefined ? env.real : R.real || null,
      style: env.style || (root.__VIDEO_META__ || {}).style,
      narration: env.narration || (root.__VIDEO_META__ || {}).narration,
      meta: env.meta,
    });
    if (P.problems.length) throw new Error(P.problems[0]);
    return P.scenes.length ? P : null;
  }

  R.mic = { plan, process, forVoice, lineup, readMic, readColor, wants, COLORS, PROX_DB, PROX_F, PAN, XF };
  R.extend({
    id: 'mic',
    order: 66,
    about:
      "where the voice is — `mic: 'auto' | { proximity, place }` (a scene, or the video): a close mic's low shelf when the realistic camera frames a face, the voice panned where its speaker stands (a shot of two or more, or a scene that asks); `voiceColor: 'inside' | 'tape'`: the voice inside your head or on a recording — the narration processed per scene in pure JS, crossfaded at the cuts, never louder at its peak",
    keys: { scene: ['mic', 'voiceColor'], video: ['mic', 'voiceColor'], audio: ['mic', 'voiceColor'], meta: ['narration'] },
    catalog: [
      {
        title: "The voice (`mic: 'auto'`, `mic: { proximity, place }`, `voiceColor` — on a scene, or next to `scenes` for every scene)",
        columns: ['key', 'what it does'],
        rows: [
          ['proximity', `'auto': a low shelf (+${PROX_DB} dB at ${PROX_F} Hz) when the realistic camera frames a person's face (close macro portrait headshot) · 0…1 · false`],
          ['place', `'auto': the voice panned where its speaker (lips: true) stands — on a shot of two or more, or on a scene whose own \`mic\` asks (a 2D actor by its x); −1…1: the speaker's screen x; at most ±${PAN} pan, equal power`],
          ['inside', COLORS.inside.about],
          ['tape', COLORS.tape.about],
        ],
      },
    ],
    validate(video, env) {
      if (!wants(video)) return [];
      const out = plan(video, { starts: (env && env.STARTS) || [], D: env && env.DURATION, real: null, style: null, narration: env && env.narration, meta: env && env.meta }).problems;
      if (!(env && env.narration && Array.isArray(env.narration.scenes)) && [video, ...(video.scenes || [])].some(s => isObj(s) && ((s.mic != null && s.mic !== false) || (s.voiceColor != null && s.voiceColor !== false))))
        out.push("mic / voiceColor: they process the narration's voice, and this video has no narration manifest — run `reely narrate` and set //@narration <name>.narration.json");
      return out;
    },
  });
})(typeof window !== 'undefined' ? window : globalThis);
