/* modules/tension.js — the tension curve: one designed line over the video that the music, the camera, the entrances, the
 * captions, the texture and the cuts all follow */
/**
 * A director thinks of a short as one arc of tension — calm, a climb, a peak, a break, a release — and every department
 * plays to it. Without a curve each scene keeps its own level (the director's per-scene intensity, as always).
 *
 *   tension: 'rise-break-release'                              a named arc over the whole video (Reel.tension.ARCS)
 *   tension: [['@start', 0.2], ['4:@peak', 1, 'inQuad'], ['@end', 0.3]]   points [time, value 0…1, ease] on the video's
 *                                                              timeline (seconds, 'N:@word', 'N:1.5', '@start', '@end',
 *                                                              '@bar#4'); the ease shapes the segment INTO its point
 *   scene: { tension: 0.8 }                                    this scene's level: a point in the middle of the scene; the
 *                                                              video's own points inside that scene give way to it
 *   Reel.tension.at(T) → 0…1 (global seconds) · S.tension (at the scene's own time) · Reel.tension.active()
 *
 * WHAT IT DRIVES (only in a video that has a curve; 0.5 is "as authored" everywhere)
 *   music        the generative score's intensity — pad level and brightness, sub, the arpeggio's density and drive —
 *                follows the curve continuously instead of stepping per scene (audio.js asks Reel.tension.at)
 *   camera       the named moves' energy: their travel, zoom and roll × 0.2 + 1.6 · tension under 0.5, × 1 + 2.4 ·
 *                (tension − 0.5) over it (2.2 at the peak) — calm moves less, a peak much more
 *   entrances    the blocks' entrances take × min(1, 1.3 − 0.6 · tension) of their time: faster above 0.5, never slower
 *                (a `land` stays on time)
 *   captions     the caption chip's and the highlight's pop × (0.4 + 1.2 · tension)
 *   texture      a moving texture's accent × (0.3 + 1.4 · tension); a still texture (//@texture static) starts to move
 *                above 0.75 (a scene's own `texture` key is final, as always)
 *   cuts         a transition takes × (1 + 2.5 · (0.5 − tension)) of its length in the calm (1.75 at most), × (1 − 0.7 ·
 *                (tension − 0.5)) over 0.5 (a scene's own duration is final); a cut into a calm stretch is soft
 *                (`soft` = (0.5 − tension) / 0.15, 0…1): a push or a slide travels (1 − soft) of the way while the
 *                new picture dissolves in, a fold or a curl fades its sheet as it leaves — a moving cut is the largest
 *                change of picture in a short, and the calm's cuts should not be the video's busiest moments
 *   the peak     above 0.5 every 2D scene (whatever camera it writes; not a droste scene) punches in on each beat of the
 *                music (zoom × 1 + 0.06 · lift · pulse; not where the scene writes its own camera pulse) and sways in the
 *                hand (± 1.2 % of the width · lift, three slow seeded sines; whole cycles under //@loop on) —
 *                lift = (tension − 0.5) / 0.45, 0…1, the picture's √lift (on sooner than the mix's); punch 0.1, sway
 *                2.2 % of the width at full lift; Reel.tension.peak(T, i)
 *   particles    below 0.5 a continuous field (a particles layer or block, the ambient layer) keeps 0.3 + 1.4 · tension
 *                of its particles — each by its own seeded rank, fading over the last 8 % (Reel.tension.densityAt)
 *   the mix      the music bus rides the curve 16 dB a unit under 0.5 (down to −8 dB) and 10 over it (up to +3), and
 *                the effects step back from the curve's own peak (Reel.tension.top(), when it reaches 0.7): +3 dB there,
 *                22 dB a unit under it, down to −14 — a whoosh in the calm is never louder than the climax's music (a
 *                curve without such a peak: 16 dB a unit around 0.5, −8…+3): bus lanes (Reel.tension.lanes) where the
 *                video's mix writes none of its own (a written lane wins)
 *   the breath   a NARRATED video's whole mix (the master bus: the voice keeps its place over the rest) rides the curve
 *                too — −5 dB in the calm (14 dB a unit under 0.5), +2.5 dB at the peak (7 dB a unit over it):
 *                Reel.tension.breath — and the music and the beds stop for a beat before the cut into the scene where
 *                the curve peaks (Reel.tension.peakCut; a declared silence, after the last word before it). The voice
 *                holds a mix's short-term loudness still, so without it a narrated short is a loudness wall.
 *                `mix: { breathe: false }` — the mix as written (no curve lanes); `breathe: { add: ['master'] }` (or
 *                true: every bus) — the curve's lane added to a written one; `{ depth: 0…2, drop: 'beat' | 'half' |
 *                seconds | false }`
 *   the score    a genre score (modules/musicgenres.js) plays every note and hit × (0.62 + 0.76 · tension) and marks a
 *                cut as hard as the curve stands there (none under 0.25, the kick from 0.5); the director's stingers ring
 *                × (0.4 + 1.2 · tension), the turn's hit moved onto the scene where the curve peaks
 *   the duck     (audio.js) in a breath between phrases the music swells back only as far as the curve has climbed
 *                toward its own peak (Reel.tension.holdAt: all of the duck held at 0.25, none at the peak; a curve that
 *                never reaches 0.7: held under 0.5, fully at 0.25), so the gaps between the sentences grow with the arc
 *                instead of pumping evenly at every cut; the duck up to 35 % shallower at the peak — and in a breathing narrated mix the
 *                music's voice band is carved under a phrase by the music's lift, that 35 % and 4 dB more, the breaths
 *                come up 1.5 dB and the music brightens and widens (audio.js PEAK)
 * Each is a function of the curve at the frame's time, so it is the same in every render.
 * `reely tension x.scene.js` draws the designed curve against the measured one (motion, loudness) and says where they part.
 */
(function (root) {
  'use strict';
  const R = root.Reel;
  const quote = v => JSON.stringify(v),
    num = v => typeof v === 'number' && isFinite(v),
    clamp = v => (v < 0 ? 0 : v > 1 ? 1 : v),
    lerp = (a, b, k) => a + (b - a) * k;

  /** Named arcs: [fraction of the video, value, ease into it]. */
  const ARCS = {
    'rise-break-release': { about: 'climbs to a peak at two thirds, breaks, and settles lower than it started', points: [[0, 0.25], [0.64, 1, 'inQuad'], [0.72, 0.3, 'outCubic'], [1, 0.15, 'ioSine']] },
    'slow-burn': { about: 'starts almost still and builds the whole way, steepest at the end', points: [[0, 0.1], [0.85, 0.85, 'inCubic'], [1, 1, 'outQuad']] },
    pulse: { about: 'three waves, each higher than the last', points: [[0, 0.3], [0.2, 0.75], [0.35, 0.35], [0.55, 0.85], [0.7, 0.4], [0.9, 1], [1, 0.5]] },
    'hook-hold': { about: 'opens on a high hook, holds the middle, lifts again for the ending', points: [[0, 0.9], [0.15, 0.5], [0.8, 0.6], [1, 0.9, 'inQuad']] },
    crescendo: { about: 'one straight climb from calm to the peak at the end', points: [[0, 0.2], [1, 1, 'inQuad']] },
    decay: { about: 'starts at the peak and lets go', points: [[0, 1], [1, 0.2, 'outCubic']] },
    steady: { about: 'level at 0.5: everything as authored, a fixed reference', points: [[0, 0.5], [1, 0.5]] },
  };
  const EASE = 'ioSine';

  const videoOf = () => R._video || {};
  const metaOf = () => root.__PAGE_META__ || R.meta || root.__VIDEO_META__ || {};
  const sceneLevel = v => (Array.isArray(v.scenes) ? v.scenes : []).map(s => (s && typeof s === 'object' && s.tension != null ? s.tension : null));
  /** Does the video have a curve? */
  const wants = (v = videoOf()) => v.tension != null || sceneLevel(v).some(x => x != null);

  /**
   * The curve's points in global seconds: [{ t, v, ease }] sorted, or a problem (thrown). `who` names the key.
   * Pure in the video and the timing.
   */
  function compile(v = videoOf()) {
    const D = R.DURATION,
      pts = [],
      own = sceneLevel(v);
    const spec = v.tension;
    if (typeof spec === 'string') {
      const arc = ARCS[spec];
      if (!arc) throw new Error(`tension: no arc ${quote(spec)}${near(spec)} — the named arcs are ${Object.keys(ARCS).join(', ')}; or write points [[time, value, ease], …]`);
      for (const [f, val, e] of arc.points) pts.push({ t: f * D, v: val, ease: e || EASE });
    } else if (Array.isArray(spec)) {
      if (!spec.length) throw new Error('tension: an empty list — write points [[time, value 0…1, ease], …] or a named arc');
      spec.forEach((p, n) => {
        const at = `tension[${n}]`;
        if (!Array.isArray(p) || p.length < 2 || p.length > 3) throw new Error(`${at}: a point is [time, value 0…1] or [time, value, ease] — got ${quote(p)}`);
        let t;
        try {
          t = R.timeAt(p[0]);
        } catch (e) {
          throw new Error(`${at}: ${e.message}`);
        }
        if (!num(t) || t < -1e-6 || t > D + 1e-6) throw new Error(`${at}: ${quote(p[0])} is ${num(t) ? t.toFixed(3) + ' s' : t}, outside the video (0–${D} s)`);
        if (!(num(p[1]) && p[1] >= 0 && p[1] <= 1)) throw new Error(`${at}: the value is a number from 0 (calm) to 1 (the peak) — got ${quote(p[1])}`);
        if (p[2] != null && !(typeof p[2] === 'string' && R.ease[p[2]])) throw new Error(`${at}: no ease ${quote(p[2])} — use one of Reel.ease: ${Object.keys(R.ease).filter(k => k !== 'spring').join(', ')}`);
        if (pts.length && t < pts[pts.length - 1].t - 1e-9)
          throw new Error(`${at}: ${quote(p[0])} (${t.toFixed(3)} s) comes before the point above it (${pts[pts.length - 1].t.toFixed(3)} s) — write the points in time order`);
        pts.push({ t, v: p[1], ease: p[2] || EASE });
      });
    } else if (spec != null) throw new Error(`tension: a named arc (${Object.keys(ARCS).join(', ')}) or points [[time, value, ease], …] — got ${quote(spec)}`);
    // a scene's own level: a point in its middle; the video's points inside that scene give way to it
    own.forEach((val, i) => {
      if (val == null) return;
      if (!(num(val) && val >= 0 && val <= 1)) throw new Error(`scene ${i + 1}: tension is this scene's level, a number from 0 (calm) to 1 (the peak) — got ${quote(val)}`);
      const a = R.SCENE_STARTS[i],
        b = R.SCENE_STARTS[i + 1];
      for (let k = pts.length - 1; k >= 0; k--) if (pts[k].t >= a && pts[k].t < b && !pts[k].scene) pts.splice(k, 1);
      pts.push({ t: (a + b) / 2, v: val, ease: EASE, scene: i + 1 });
    });
    pts.sort((p, q) => p.t - q.t);
    return pts;
  }
  function near(s) {
    const low = String(s).toLowerCase(),
      hit = Object.keys(ARCS).find(k => k.replace(/-/g, '') === low.replace(/[-_ ]/g, '') || k.startsWith(low.slice(0, 4)));
    return hit ? ` — did you mean '${hit}'?` : '';
  }
  let CACHE = { video: null, D: NaN, pts: null };
  function points() {
    const v = videoOf();
    if (CACHE.video !== v || CACHE.D !== R.DURATION) CACHE = { video: v, D: R.DURATION, pts: wants(v) ? compile(v) : null };
    return CACHE.pts;
  }
  /** The value of a compiled curve at global T. A loop runs from its last point back round to its first. */
  function valueOf(pts, T, loop, D) {
    if (!pts || !pts.length) return 0.5;
    const n = pts.length;
    if (n === 1) return pts[0].v;
    if (loop) {
      T = ((T % D) + D) % D;
      if (T < pts[0].t || T >= pts[n - 1].t) {
        const a = pts[n - 1],
          b = pts[0],
          span = b.t + D - a.t,
          x = T >= a.t ? T - a.t : T + D - a.t;
        return span > 1e-9 ? lerp(a.v, b.v, R.ease[b.ease] ? R.ease[b.ease](clamp(x / span)) : x / span) : b.v;
      }
    }
    if (T <= pts[0].t) return pts[0].v;
    if (T >= pts[n - 1].t) return pts[n - 1].v;
    let k = 1;
    while (k < n - 1 && pts[k].t <= T) k++;
    const a = pts[k - 1],
      b = pts[k],
      span = b.t - a.t;
    if (span <= 1e-9) return b.v;
    return lerp(a.v, b.v, R.ease[b.ease]((T - a.t) / span));
  }
  /** Reel.tension.at(T): the designed tension at global seconds T, 0…1 (0.5 in a video without a curve). */
  function at(T) {
    return clamp(valueOf(points(), +T || 0, metaOf().loop === 'on', R.DURATION));
  }
  const active = () => !!points();

  // the drivers: each a pure function of the curve at a time (0.5 → exactly 1, as authored)
  // the camera's named moves: × 0.2 in the stillest calm, as written at 0.5, × 2.2 at the peak (it climbs faster than it
  // sinks: a climax is where the frame travels) · a cut: 1.75× as long in the calm (a slow cut changes the picture less a
  // second), 0.65× at the peak
  const camEnergy = z => (z < 0.5 ? 0.2 + 1.6 * z : 1 + 2.4 * (z - 0.5)),
    pace = z => Math.min(1, 1.3 - 0.6 * z),
    popOf = z => 0.4 + 1.2 * z,
    cutOf = z => (z < 0.5 ? Math.min(1.75, 1 + 2.5 * (0.5 - z)) : 1 - 0.7 * (z - 0.5)),
    // … and under 0.5 a moving cut is soft: its pictures travel (1 − soft) of the way while the new one dissolves in —
    // 0 at 0.5, 1 from 0.35 down: the calmest cut is a dissolve (a moving cut over a thin-lined picture changes nearly
    // every pixel it moves, however little it travels)
    softOf = z => clamp((0.5 - z) / 0.15);
  // above 0.5 the picture gets energy of its own, whatever camera the scene writes (0 at 0.5 and under, 1 from 0.95):
  // a punch-in on every beat of the music and a hand-held sway — the climax breathes with the score
  const lift = z => clamp((z - 0.5) / 0.45),
    DRIVE = { punch: 0.1, sway: 0.022, hz: [0.12, 0.52], decay: null, sub: 'beat' }, // the zoom on a beat at full lift · the sway × the frame width · its band
    // below 0.5 the field thins: a continuous particle field (the fx layers, the ambient) keeps this share of its particles
    density = z => clamp(0.3 + 1.4 * z),
    // the music and the effects ride the curve: a bus lane in dB (0 at 0.5) when the video writes none of its own
    // (dB a unit under 0.5 · over it · the floor · the ceiling): the calm sinks further than the peak rises
    LANE = { music: [16, 10, -8, 3], fx: [16, 16, -8, 3] },
    laneDb = (bus, z) => {
      const [calm, up, lo, hi] = LANE[bus];
      return z < 0.5 ? Math.max(lo, calm * (z - 0.5)) : Math.min(hi, up * (z - 0.5));
    },
    // a curve with a real peak (FXPEAK.min or higher): the effects step back from it — the lane is the ceiling at the
    // peak and FXPEAK.slope dB lower a unit under it (down to the floor), so a whoosh in the calm is never louder than the
    // climax's music; a curve without a peak keeps laneDb's lane
    FXPEAK = { min: 0.7, slope: 22, floor: -14 },
    fxDb = (z, top) => (top >= FXPEAK.min ? Math.max(FXPEAK.floor, LANE.fx[3] + FXPEAK.slope * (Math.min(z, top) - top)) : laneDb('fx', z)),
    // a narrated video breathes: the whole mix (the master bus — the voice with the rest, so the words keep their place
    // over the music) 14 dB per unit of tension under 0.5, down to −5 dB from 0.14; 7 dB per unit over it, up to +2.5
    // dB from 0.8 — the voice alone holds the short-term loudness still, a music lane moves a voiced mix by a LU or two
    BREATH = { calm: 14, peak: 7, low: -5, high: 2.5 },
    breathDb = (z, depth = 1) => depth * (z < 0.5 ? Math.max(BREATH.low, BREATH.calm * (z - 0.5)) : Math.min(BREATH.high, BREATH.peak * (z - 0.5)));
  const named = c => typeof c === 'string' || (c && typeof c === 'object' && !Array.isArray(c) && typeof c.move === 'string');
  const plainObj = c => c && typeof c === 'object' && !Array.isArray(c);
  /** The sway's waves (3 sines a side, seeded); under //@loop on whole cycles over the video, so the frame closes. */
  let SWAYW = null;
  function swayWaves() {
    const loop = metaOf().loop === 'on',
      D = R.DURATION;
    if (SWAYW && SWAYW.D === D && SWAYW.loop === loop && SWAYW.hz === DRIVE.hz) return SWAYW;
    const r = R.rng('tension:sway'),
      side = () => {
        const w = [];
        for (let k = 0; k < 3; k++) {
          let f = DRIVE.hz[0] + (DRIVE.hz[1] - DRIVE.hz[0]) * ((k + r()) / 3);
          if (loop && D > 0) f = Math.max(1, Math.round(f * D)) / D;
          w.push([[1, 0.55, 0.3][k], 2 * Math.PI * f, r() * 2 * Math.PI]);
        }
        return w;
      };
    return (SWAYW = { D, loop, hz: DRIVE.hz, x: side(), y: side() });
  }
  const waveAt = (w, T) => (w[0][0] * Math.sin(w[0][1] * T + w[0][2]) + w[1][0] * Math.sin(w[1][1] * T + w[1][2]) + w[2][0] * Math.sin(w[2][1] * T + w[2][2])) / 1.85;
  /** Does scene i take the peak's energy? Not a 3D shot (its own lens moves), not a droste scene (the camera is refused there). */
  function energised(v, sc) {
    const style = metaOf().style;
    if (style === 'realistic' || style === 'three3d' || style === 'space') return false;
    if (sc && sc.droste != null ? sc.droste !== false : v.droste != null && v.droste !== false) return false;
    return true;
  }
  /**
   * The peak's own energy in scene i at global T → { zoom (a factor), dx, dy (px the world moves) }: { 1, 0, 0 } at 0.5
   * and under, in a 3D style, on a droste scene; the beat's punch-in only where the scene has no pulse of its own and the
   * video a beat grid. Pure.
   */
  const REST = { zoom: 1, dx: 0, dy: 0 };
  function peak(T, i) {
    const L = Math.sqrt(lift(at(T))), // the picture's lift comes on sooner than the mix's: the climb already moves
      v = videoOf(),
      sc = Array.isArray(v.scenes) ? v.scenes[i] : null;
    if (!(L > 0) || !active() || !energised(v, sc)) return REST;
    const c = sc && typeof sc === 'object' && sc.camera != null ? sc.camera : v.camera,
      own = (plainObj(c) && c.pulse != null) || (plainObj(sc && sc.camera) && sc.camera.pulse != null),
      w = swayWaves(),
      a = DRIVE.sway * L * R.W;
    return {
      zoom: !own && R.beats && R.beats.has && R.beats.has() ? 1 + DRIVE.punch * L * R.beats.pulse(T, { attack: 0.05, decay: DRIVE.decay || undefined, sub: DRIVE.sub }) : 1,
      dx: a * waveAt(w.x, T),
      dy: a * 0.8 * waveAt(w.y, T),
    };
  }
  function cameraMod(state, T, S) {
    const v = videoOf(),
      sc = Array.isArray(v.scenes) ? v.scenes[S.i] : null,
      c = sc && typeof sc === 'object' && sc.camera != null ? sc.camera : v.camera,
      CX = R.W / 2,
      CY = R.H / 2;
    if (named(c)) {
      const e = camEnergy(at(T));
      state.x = CX + (state.x - CX) * e;
      state.y = CY + (state.y - CY) * e;
      state.zoom = 1 + (state.zoom - 1) * e;
      state.rot *= e;
    }
    const pk = peak(T, S.i);
    if (pk !== REST) {
      // in the hand on the content (modules/camera.js hx, hy, hz): the ground holds still, so a patterned background
      // (halftone's screen, paper) is not a whole new frame for the encoder on every frame of the climax
      state.hz = (state.hz || 1) * pk.zoom;
      state.hx = (state.hx || 0) + pk.dx;
      state.hy = (state.hy || 0) + pk.dy;
    }
    return state;
  }
  /** The curve's height: its largest value over the video, sampled every 0.1 s (0.5 without a curve). Pure. */
  let TOP = { pts: null, D: NaN, v: 0.5 };
  function top() {
    const p = points(),
      D = R.DURATION;
    if (!p) return 0.5;
    if (TOP.pts === p && TOP.D === D) return TOP.v;
    const n = Math.max(2, Math.ceil(D / 0.1));
    let hi = 0;
    for (let k = 0; k <= n; k++) hi = Math.max(hi, at((D * k) / n));
    TOP = { pts: p, D, v: hi };
    return hi;
  }
  /** The effects' lane at global T (dB): fxDb on the curve's own height. */
  const fxAt = T => fxDb(at(T), top());
  /**
   * How much of the duck a breath between two phrases holds at global T, 0 (the music swells back fully) … 1 (it stays
   * under): a curve with a real peak lets the music swell in a breath only as far as the curve has climbed toward that
   * peak — all of it there, none at 0.25 — so the gaps between the sentences grow with the arc instead of pumping evenly;
   * a curve without a peak holds all of it at 0.25 and under, none from 0.5 (pure).
   */
  const holdOf = (z, hi) => (hi >= FXPEAK.min ? clamp((hi - z) / (hi - 0.25)) : clamp((0.5 - z) / 0.25));
  const holdAt = T => holdOf(at(T), top());
  /** The bus lanes the curve writes: { music, fx } rows [t, dB, ease] every 0.25 s over the video (pure). */
  function lanes(D = R.DURATION) {
    if (!active() || !(D > 0)) return null;
    const out = { music: [], fx: [] },
      n = Math.max(2, Math.ceil(D / 0.25)),
      hi = top();
    for (let k = 0; k <= n; k++) {
      const t = (D * k) / n,
        z = at(t);
      out.music.push([t, +laneDb('music', z).toFixed(3), 'linear']);
      out.fx.push([t, +fxDb(z, hi).toFixed(3), 'linear']);
    }
    return out;
  }
  /** The breath of a narrated mix: mix.lanes.master rows [t, dB, 'linear'] every 0.25 s over the video, × depth (pure). */
  function breath(D = R.DURATION, depth = 1) {
    if (!active() || !(D > 0) || !(depth > 0)) return null;
    const out = [],
      n = Math.max(2, Math.ceil(D / 0.25));
    for (let k = 0; k <= n; k++) {
      const t = (D * k) / n;
      out.push([t, +breathDb(at(t), depth).toFixed(3), 'linear']);
    }
    return out;
  }
  /**
   * The breath before the peak: where the curve first reaches its height (at least 0.7, and 0.3 over its calmest), the
   * cut into that scene → { t: the cut, scene: its index (0-based), value } — null for a level curve, a peak in the
   * first scene or no curve (pure).
   */
  function peakCut() {
    if (!active()) return null;
    const D = R.DURATION,
      n = Math.max(2, Math.ceil(D / 0.1));
    let hi = -1,
      lo = 2,
      tp = 0;
    for (let k = 0; k <= n; k++) {
      const t = (D * k) / n,
        z = at(t);
      if (z > hi + 1e-9) (hi = z), (tp = t);
      lo = Math.min(lo, z);
    }
    if (hi < 0.7 || hi - lo < 0.3) return null;
    const S0 = R.SCENE_STARTS || [];
    let i = 0;
    while (i + 1 < S0.length - 1 && S0[i + 1] <= tp + 1e-9) i++;
    return i > 0 ? { t: S0[i], scene: i, value: hi } : null;
  }
  /** The share of a continuous particle field kept at global T (1 without a curve, and from 0.5 up). */
  const densityAt = T => (active() ? density(at(T)) : 1);
  let undrive = null;
  const entrancePace = (S, t0) => pace(at(R.SCENE_STARTS[S.i] + t0));

  const api = { at, active, points: () => (points() || []).map(p => Object.assign({}, p)), compile, valueOf, ARCS, drivers: { camEnergy, pace, popOf, cutOf, softOf, lift, density, laneDb, fxDb, holdOf, breathDb }, lanes, top, fxAt, holdAt, FXPEAK, LANE, breath, peakCut, BREATH, densityAt, peak, DRIVE };
  const def = R.extend({
    id: 'tension',
    order: 15,
    about:
      "the tension curve — `tension: 'rise-break-release'` (a named arc), points [[time, value, ease], …] or a scene's `tension: 0.8`; Reel.tension.at(T), S.tension; it drives the score's intensity, the camera's energy, the entrances, the captions' pop, the texture's accent and the cuts' length",
    keys: { video: ['tension'], scene: ['tension'] },
    boot(env) {
      CACHE = { video: null, D: NaN, pts: null };
      TOP = { pts: null, D: NaN, v: 0.5 };
      SWAYW = null;
      if (undrive) undrive();
      undrive = null;
      // a re-boot (another video on the same page) starts clean: no modifier, no pace left over from the last one
      if (R.camera && R.camera.modify) R.camera.modify('tension', null);
      const paces = R.blocks && R.blocks.paces;
      if (paces && paces.includes(entrancePace)) paces.splice(paces.indexOf(entrancePace), 1);
      if (!points()) return; // no curve: nothing changes anywhere
      const video = env.video;
      if (R.camera && R.camera.modify) R.camera.modify('tension', cameraMod);
      if (paces) paces.push(entrancePace);
      if (R.texture && R.texture.drive)
        undrive = R.texture.drive((i, local, a, spec) => {
          const z = at(R.SCENE_STARTS[i] + local);
          return spec.mode === 'live' ? a * clamp(0.3 + 1.4 * z) : Math.max(a, clamp((z - 0.75) * 4));
        });
      const cs = video.captionStyle && typeof video.captionStyle === 'object' ? video.captionStyle : {};
      if (cs.pop == null) {
        const pop = T => popOf(at(T));
        pop.engine = 'tension'; // installed by this module, not written in the scene file: the record's fingerprint reads the curve (fingerprint()) instead
        video.captionStyle = Object.assign({}, cs, { pop });
      }
    },
    scene(S) {
      if (!('tension' in S)) Object.defineProperty(S, 'tension', { get: () => at(S.T), enumerable: false });
    },
    /** The cut into scene i takes longer when calm, shorter at a peak — unless the scene says its own duration. */
    transition(i, tr) {
      if (!active() || !(tr.duration > 0) || tr.type === 'cut') return;
      const own = videoOf().scenes && videoOf().scenes[i] && videoOf().scenes[i].transition,
        z = at(R.SCENE_STARTS[i]),
        k = own && own.duration != null ? 1 : cutOf(z),
        st = metaOf().style,
        soft = st === 'realistic' || st === 'three3d' || st === 'space' ? 0 : softOf(z), // a 3D shot's cuts are its own
        out = {};
      if (Math.abs(k - 1) > 1e-9) out.duration = tr.duration * k;
      if (soft > 0) out.soft = soft; // a moving cut in the calm travels less and dissolves (engine.js push / slide, cuts.js fold / curl)
      return Object.keys(out).length ? out : undefined;
    },
    validate(video) {
      if (!video || typeof video !== 'object' || !wants(video)) return [];
      try {
        compile(video);
      } catch (e) {
        return [e.message];
      }
      return [];
    },
    /** record.py's scene cache: every scene's frames follow the whole curve ('' without one). */
    fingerprint() {
      const p = points();
      return p ? `|tension:${JSON.stringify(p.map(q => [+q.t.toFixed(6), q.v, q.ease]))}` : '';
    },
    catalog: [
      {
        title: 'Tension arcs (`tension: \'<name>\'` next to `scenes`; or points `[[time, value, ease], …]`, or a scene\'s `tension: 0.8`)',
        columns: ['arc', 'shape', 'points (share of the video, value)'],
        rows: Object.keys(ARCS).map(k => [k, ARCS[k].about, ARCS[k].points.map(p => `${p[0]} → ${p[1]}`).join(' · ')]),
      },
    ],
  });
  for (const k of Object.keys(api)) if (!(k in def)) def[k] = api[k];
  R.tension = def;
})(typeof window !== 'undefined' ? window : globalThis);
