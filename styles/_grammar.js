/*!
 * styles/_grammar.js — the film grammar of the realistic camera (loaded by styles/realistic.js; stage 8 of PROGRAM.md)
 * ─────────────────────────────────────────────────────────────────────────────
 * Pure functions of their arguments, shared by the renderer, the build's validation and the unit tests:
 *
 *   operatorAt(t, seed, amount)   a camera operator's hands: the breath, the sway of the body, a slight tremor — pan,
 *                                 tilt and roll in radians and a lift in metres; 0 is a locked-off camera, 1 a handheld
 *                                 shot, 0.25 the subtle hold a moving shot of a person gets by default. Never periodic:
 *                                 the breath's rate wanders, the sway is noise.
 *   plan(shots)                   the coverage across the cuts: the 180° rule (a pair keeps its screen sides from shot to
 *                                 shot) and the eyeline match (a single of one of the pair looks just off the lens toward
 *                                 the side the other stood on, the camera turned a little toward that side)
 *   warnings(plan, shots)         one line per crossing of the line, for the build
 *   keyWord(say)                  the first *starred* word of a scene's say: where the opening rack focus lands
 */
(function (R) {
  'use strict';
  const REAL = (R.real = R.real || {}),
    GR = (REAL.grammar = {}),
    PI = Math.PI,
    D2R = PI / 180,
    n1 = (x, s) => (R.noise ? R.noise.n1(x, s) * 2 - 1 : 0),
    fbm = (t, s, f) => n1(t * f, s) * 0.62 + n1(t * f * 2.13, s + 7) * 0.26 + n1(t * f * 4.7, s + 13) * 0.12;

  // degrees of pan, tilt and roll at amount 1 (a handheld shot), the breath's mean rate and the sway's (Hz)
  GR.HANDHELD = { pan: 0.5, tilt: 0.38, roll: 0.7, breath: 0.24, sway: 0.11, lift: 0.006 };
  GR.SUBTLE = 0.25; // the default hold of a moving shot with a person in the lead: felt, never seen

  /** The operator's hands at t: { pan, tilt, roll } in radians and { lift } in metres. Pure; 0 for amount ≤ 0. */
  GR.operatorAt = function (t, seed, amount) {
    if (!(amount > 0)) return { pan: 0, tilt: 0, roll: 0, lift: 0 };
    const H = GR.HANDHELD,
      s = (seed | 0) % 100000,
      // the breath: a slow rise and fall whose rate wanders (its phase drifts with slow noise) — never a clock
      ph = 2 * PI * H.breath * t + 2.2 * n1(t * 0.06, s + 101),
      br = Math.sin(ph) + 0.35 * Math.sin(2 * ph + 0.6),
      sw = k => fbm(t, s + k, H.sway), // the body's sway: the weight on the feet, the arms
      tr = k => n1(t * 1.7, s + k) * 0.12, // a slight tremor of the hands
      d = D2R * amount;
    return {
      pan: (sw(11) * 0.85 + tr(31)) * H.pan * d,
      tilt: (sw(17) * 0.6 + br * 0.32 + tr(37)) * H.tilt * d,
      roll: (sw(23) * 0.9 + br * 0.12) * H.roll * d,
      lift: br * H.lift * amount,
    };
  };

  /** A person's identity across shots: the cast member and its seed (two seeds are two people). */
  GR.PEOPLE = ['man', 'woman', 'elder', 'child', 'face'];
  GR.idOf = s => {
    const o = (s && s.options) || {};
    return String(s.object) + (o.seed != null ? '#' + o.seed : '');
  };
  const sideName = v => (v > 0 ? 'right' : 'left');

  /**
   * The coverage plan. `shots[i]` is null (no shot, or a scene the rule leaves alone) or { people: [{ id, x }], angle,
   * line } — the people in written order with their `at` x (null: laid out left to right), the camera angle as written
   * (degrees, null when not written) and the shot's `line` (false: the rule leaves this scene alone; 'cross': a crossing
   * on purpose — the screen sides turn from here on). Returns per scene { front, crossed, angle, eyeline, partner,
   * screen }: front 1 when the camera stands on the line's near side, the camera angle to use when none is written,
   * the eyeline (+1: look just off the lens to screen right, −1: left) for a single of one of the last pair, who the
   * partner is, and the screen side of every person of a pair (−1 left, +1 right).
   */
  GR.SINGLE_TURN = 18; // degrees the camera turns toward the partner's side for a single
  GR.plan = function (shots) {
    let mem = null; // the last pair: { a, b, screen: { id: ±1 }, scene }
    return (shots || []).map((s, i) => {
      const out = { front: 1, crossed: false, angle: null, eyeline: null, partner: null, screen: null, against: null };
      if (!s || s.line === false || !Array.isArray(s.people) || !s.people.length) return out;
      const az = s.angle == null ? 0 : s.angle,
        front = Math.cos(az * D2R) >= 0 ? 1 : -1;
      out.front = front;
      const P = s.people;
      if (P.length >= 2) {
        const xs = P.map((p, n) => (p.x != null ? p.x : n)),
          [A, B] = P,
          sa = (Math.sign(xs[0] - xs[1]) || -1) * front, // A's screen side, relative to B, as this camera sees it
          screen = { [A.id]: sa, [B.id]: -sa };
        if (mem && A.id !== B.id && mem.screen[A.id] != null && mem.screen[B.id] != null && mem.screen[A.id] !== sa) {
          if (s.line === 'cross') mem = null;
          else {
            out.crossed = true;
            out.against = mem.scene;
          }
        }
        out.screen = screen;
        mem = { a: A.id, b: B.id, screen, scene: i };
        return out;
      }
      const p = P[0];
      if (!mem || mem.screen[p.id] == null || mem.a === mem.b) return out;
      const other = mem.a === p.id ? mem.b : mem.a,
        side = mem.screen[other]; // where the partner stood on screen
      if (front < 0) {
        if (s.line === 'cross') {
          // a crossing on purpose: from here on, the screen sides are turned
          mem = { a: mem.a, b: mem.b, screen: { [mem.a]: -mem.screen[mem.a], [mem.b]: -mem.screen[mem.b] }, scene: i };
        } else {
          out.crossed = true;
          out.against = mem.scene;
        }
        return out;
      }
      out.partner = other;
      out.eyeline = side;
      if (s.angle == null) out.angle = GR.SINGLE_TURN * side; // + turns the camera toward +x: screen right from the front
      return out;
    });
  };

  /** The build's lines for a plan: one per crossing of the line. */
  GR.warnings = function (plan, shots) {
    const out = [];
    (plan || []).forEach((p, i) => {
      if (!p.crossed) return;
      const s = shots[i],
        prev = shots[p.against],
        names = prev.people.slice(0, 2).map(x => x.id.replace(/#.*/, '')),
        where = prev.people.length > 1 ? `the ${names[0]} stood screen-${sideName(plan[p.against].screen[prev.people[0].id])} of the ${names[1]} in scene ${p.against + 1}` : `scene ${p.against + 1}`;
      out.push(`scene ${i + 1}: the camera crosses the line — ${where}, and this shot ${s.people.length > 1 ? 'swaps their sides' : 'looks from the far side of them'} (the 180° rule). Keep the camera on the same side, or write line: 'cross' on the shot if the crossing is the point`);
    });
    return out;
  };

  /** The first *starred* word of a say (the stars mark the scene's key words), or null. */
  GR.keyWord = function (say) {
    const m = /\*([^*]+)\*/.exec(String(say || ''));
    if (!m) return null;
    const w = m[1].trim().split(/\s+/)[0].replace(/[^\p{L}\p{N}'-]/gu, '');
    return w || null;
  };
})(window.Reel);
