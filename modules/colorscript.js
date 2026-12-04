/* modules/colorscript.js — the colour script: palette, light and grade move through the video as one designed arc */
/**
 * A colour script is the one-strip plan of a film's colour (Pixar paints one before a frame is animated). Here it is data:
 *
 *   colorscript: 'auto'                                   the colour follows the tension curve (modules/tension.js; the
 *                                                         video needs one): calm is cool, desaturated and soft; the peak
 *                                                         is hot, saturated, contrasty and accent-heavy; the release after
 *                                                         the peak is warm and light
 *   colorscript: [[time, { palette, hue, sat, light, temp, grade, accent }, ease], …]
 *                                                         keys on the video's timeline (seconds, 'N:@word', 'N:1.5',
 *                                                         '@start', '@end', '@bar#4'); the ease shapes the segment INTO the key
 *
 *   palette   a name from palettes.json (or { paper, ink, accent, colors }): where the style's palette slots go. Between
 *             two keys each slot is blended in OKLab. Without it: the style's own palette (the world's, in a world)
 *   hue       degrees the whole picture turns (−180…180)          sat     chroma × (0…2, 1 as authored)
 *   light     −0.5…0.5: darker … lighter mid-tones                 temp    −1 (cool, blue) … 1 (warm, amber)
 *   accent    0…1: the palette's accent (and the slots that share its hue) pushed to full chroma, the picture a little richer
 *   grade     { lift, gamma, gain, contrast, vignette } or a preset: 'soft' 'film' 'punch'
 *             lift −0.2…0.2 (the black level) · gamma 0.5…2 · gain 0.5…1.5 (the white level) · contrast 0.5…2 (an S-curve
 *             about the middle grey) · vignette 0…1 (the corners darken)
 * A key states the whole look: a field it leaves out is neutral (palette: the style's own). Before the first key the
 * first key holds; after the last, the last (a //@loop on video runs from the last key back round to the first).
 *
 * HOW IT IS APPLIED. The style draws exactly as it always does; the frame it drew is graded afterwards (a `post` hook:
 * after the scene, the over tracks and the hud, before the texture pass and the captions):
 *   1. the palette move as one affine colour transform, fitted (least squares, held toward the identity) so that each of
 *      the style's slots — six colours, accent, ink, paper — lands on its target slot: every style's slots move, sprites,
 *      gradients and hand-drawn colours with them, and its drawing does not change
 *   2. hue, saturation (and the accent's richness) and temperature as colour matrices
 *   3. a tone curve per channel: lift, gamma, light, the contrast S-curve, gain
 *   4. the vignette
 * Pure in the frame's pixels and time: the same frame always grades the same way, in any order of rendering.
 *
 * READABILITY. A grade must never break a label:
 *   - S.ink (the line / label colour that reads on the scene's ground) is re-derived per frame: when the grade would lift
 *     a dark ink (or sink a light one) toward the ground, the ink drawn is darkened (lightened) until the graded ink is as
 *     deep as the authored one;
 *   - every title and label of the frame is measured before and after the grade (the layout QA's own measure): one that
 *     would drop under 3 : 1 (and lose contrast to the grade) gets the grade pulled back over its box, feathered, just as
 *     far as it must — and the clamp is reported (Reel.colorscript.clamps(), the layout item's `grade`, `reely check`);
 *   - the captions are painted after the grade: their chip is the style's, always readable.
 *
 * LIVING STYLES. The base the script grades is the palette of the world that paints the frame (modules/worlds.js): a
 * world's own palette (worlds: [{ style: 'pixel', palette: 'arctic' }]) is that base, so 'auto' grades the arctic
 * pixels, and a key's `palette` says where the world's slots go — in every world alike. A world change in flight is
 * graded once, with the palette of the world that shows most of the frame.
 *
 *   Reel.colorscript.at(T) → the look at global T · .describe(T) → { tension, look, base, target, graded } (hex slots)
 *   .active() · .clamps() (the last graded frame's) · pure maths for tests: lab, fit, curve, autoLook, contrast …
 * `reely colorscript x.scene.js` paints the colour script itself: out/<name>/colorscript.latest.png (+ .json).
 */
(function (root) {
  'use strict';
  const R = root.Reel;
  const quote = v => JSON.stringify(v),
    num = v => typeof v === 'number' && isFinite(v),
    plain = v => !!v && typeof v === 'object' && !Array.isArray(v),
    clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v),
    lerp = (a, b, k) => a + (b - a) * k,
    smoothstep = (a, b, x) => {
      const k = clamp01((x - a) / (b - a));
      return k * k * (3 - 2 * k);
    };
  const metaOf = () => root.__PAGE_META__ || R.meta || root.__VIDEO_META__ || {};
  const videoOf = () => R._video || {};
  function lev(a, b) {
    const d = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      let p = d[0];
      d[0] = i;
      for (let j = 1; j <= b.length; j++) {
        const q = d[j];
        d[j] = Math.min(d[j] + 1, d[j - 1] + 1, p + (a[i - 1] === b[j - 1] ? 0 : 1));
        p = q;
      }
    }
    return d[b.length];
  }
  const near = (s, list) => {
    const hit = list.map(k => [k, lev(String(s).toLowerCase(), k.toLowerCase())]).sort((x, y) => x[1] - y[1])[0];
    return hit && hit[1] <= Math.max(2, hit[0].length / 3) ? ` — did you mean '${hit[0]}'?` : '';
  };

  // ── colour maths: float sRGB 0…1 ↔ OKLab (no rounding on the way) ─────────────────────────────────────────────────
  const s2l = v => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
  const l2s = v => (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);
  /** sRGB [r, g, b] (0…1) → OKLab [L, a, b]. */
  function toLab(c) {
    const r = s2l(c[0]),
      g = s2l(c[1]),
      b = s2l(c[2]);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b),
      m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b),
      s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [
      0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
      1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
    ];
  }
  /** OKLab → sRGB [r, g, b], clamped to 0…1 (the gamut's edge). */
  function fromLab(L) {
    const l = Math.pow(L[0] + 0.3963377774 * L[1] + 0.2158037573 * L[2], 3),
      m = Math.pow(L[0] - 0.1055613458 * L[1] - 0.0638541728 * L[2], 3),
      s = Math.pow(L[0] - 0.0894841775 * L[1] - 1.291485548 * L[2], 3);
    return [
      clamp01(l2s(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s)),
      clamp01(l2s(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s)),
      clamp01(l2s(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s)),
    ];
  }
  /** Any CSS colour the engine reads → [r, g, b] 0…1. */
  const rgbOf = c => {
    const p = R.parseColor(String(c));
    return [p[0] / 255, p[1] / 255, p[2] / 255];
  };
  const hexOf = c =>
    '#' +
    c
      .map(v =>
        Math.round(clamp01(v) * 255)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('');
  /** Two sRGB colours blended in OKLab at k (each slot of a palette move is one of these). */
  function blendLab(a, b, k) {
    if (k <= 0) return a.slice();
    if (k >= 1) return b.slice();
    const A = toLab(a),
      B = toLab(b);
    return fromLab([lerp(A[0], B[0], k), lerp(A[1], B[1], k), lerp(A[2], B[2], k)]);
  }
  /** WCAG relative luminance of sRGB 0…1, and the contrast ratio of two luminances (what the layout QA measures). */
  const wlum = c => 0.2126 * s2l(c[0]) + 0.7152 * s2l(c[1]) + 0.0722 * s2l(c[2]);
  const ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

  // ── palettes → slots ──────────────────────────────────────────────────────────────────────────────────────────────
  /** The slots a palette move maps, in order: the six scheme colours, the accent, the ink, the paper. */
  const SLOTS = ['color 1', 'color 2', 'color 3', 'color 4', 'color 5', 'color 6', 'accent', 'ink', 'paper'];
  const WEIGHT = [1, 1, 1, 1, 1, 1, 1.5, 2.5, 2.5]; // the ink and the paper carry the readability: the fit holds them hardest
  /** A palette (a style's, Reel.palette's, a palettes.json entry, { paper, ink, accent, colors }) → 9 sRGB slots, or null. */
  function slotsOf(p) {
    if (!plain(p)) return null;
    const list = Array.isArray(p.list) && p.list.length ? p.list : Array.isArray(p.colors) && p.colors.length ? p.colors : null;
    if (!list || typeof p.ink !== 'string') return null;
    const paper = p.paper || p.white;
    if (typeof paper !== 'string') return null;
    const out = [];
    for (let i = 0; i < 6; i++) out.push(rgbOf(list[i % list.length]));
    out.push(rgbOf(p.accent || list[0]), rgbOf(p.ink), rgbOf(paper));
    return out;
  }
  /** Two slot lists blended slot by slot in OKLab. */
  const blendSlots = (A, B, k) => A.map((a, j) => blendLab(a, B[j], k));

  // ── the transform: an affine colour matrix (3 × 4, rows r g b: [m0 m1 m2 offset]) and a tone curve ─────────────────
  const IDENT = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
  /** Solve the 4 × 4 system A x = y (Gauss with partial pivoting). */
  function solve4(A, y) {
    const M = A.map((row, i) => row.concat([y[i]]));
    for (let c = 0; c < 4; c++) {
      let p = c;
      for (let r = c + 1; r < 4; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      if (p !== c) [M[p], M[c]] = [M[c], M[p]];
      const d = M[c][c];
      if (Math.abs(d) < 1e-12) return null;
      for (let r = 0; r < 4; r++) {
        if (r === c) continue;
        const f = M[r][c] / d;
        if (f) for (let k = c; k < 5; k++) M[r][k] -= f * M[c][k];
      }
    }
    return M.map((row, i) => row[4] / row[i]);
  }
  /**
   * The affine transform that carries the slots `from` onto `to` (sRGB 0…1), least squares with weights `w`, held toward
   * the identity by `lambda` (a palette has 9 slots and the transform 12 numbers: the hold keeps it a grade, not a warp).
   * → 12 numbers, rows r g b of [m0 m1 m2 offset].
   */
  function fit(from, to, w = WEIGHT, lambda = 0.02) {
    const A = [0, 1, 2, 3].map(() => [0, 0, 0, 0]);
    from.forEach((f, j) => {
      const x = [f[0], f[1], f[2], 1];
      for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) A[a][b] += (w[j] || 1) * x[a] * x[b];
    });
    for (let a = 0; a < 4; a++) A[a][a] += lambda;
    const out = [];
    for (let c = 0; c < 3; c++) {
      const y = [0, 0, 0, 0];
      from.forEach((f, j) => {
        const x = [f[0], f[1], f[2], 1];
        for (let a = 0; a < 4; a++) y[a] += (w[j] || 1) * x[a] * to[j][c];
      });
      y[c] += lambda; // toward the identity row: 1 on its own channel, 0 elsewhere and for the offset
      const m = solve4(A, y);
      out.push(...(m || IDENT.slice(c * 4, c * 4 + 4)));
    }
    return out;
  }
  /** a ∘ b for two affine 3 × 4 matrices (b first). */
  function compose(a, b) {
    const o = [];
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) o.push(a[r * 4] * b[c] + a[r * 4 + 1] * b[4 + c] + a[r * 4 + 2] * b[8 + c]);
      o.push(a[r * 4] * b[3] + a[r * 4 + 1] * b[7] + a[r * 4 + 2] * b[11] + a[r * 4 + 3]);
    }
    return o;
  }
  const affine = (m, c) => [0, 1, 2].map(r => m[r * 4] * c[0] + m[r * 4 + 1] * c[1] + m[r * 4 + 2] * c[2] + m[r * 4 + 3]);
  /** Saturation s and a hue turn of deg degrees about the luma axis (the SVG feColorMatrix definitions). */
  function hueSat(s, deg) {
    const S = [
      0.213 + 0.787 * s,
      0.715 - 0.715 * s,
      0.072 - 0.072 * s,
      0,
      0.213 - 0.213 * s,
      0.715 + 0.285 * s,
      0.072 - 0.072 * s,
      0,
      0.213 - 0.213 * s,
      0.715 - 0.715 * s,
      0.072 + 0.928 * s,
      0,
    ];
    if (!deg) return S;
    const a = (deg * Math.PI) / 180,
      co = Math.cos(a),
      si = Math.sin(a);
    const H = [
      0.213 + co * 0.787 - si * 0.213,
      0.715 - co * 0.715 - si * 0.715,
      0.072 - co * 0.072 + si * 0.928,
      0,
      0.213 - co * 0.213 + si * 0.143,
      0.715 + co * 0.285 + si * 0.14,
      0.072 - co * 0.072 - si * 0.283,
      0,
      0.213 - co * 0.213 - si * 0.787,
      0.715 - co * 0.715 + si * 0.715,
      0.072 + co * 0.928 + si * 0.072,
      0,
    ];
    return compose(H, S);
  }
  /** Temperature t (−1 cool … 1 warm) as channel gains. */
  /** Temperature t (−1 cool … 1 warm) as a white balance after the tone curve: channel gains, so a light frame still warms (blue falls). */
  const tempGains = t => [1 + 0.2 * t, 1 + 0.03 * t, 1 - 0.16 * t];
  /** The tone curve at x (0…1): lift → gamma → light → contrast S-curve → gain. Neutral at lift 0, gamma 1, light 0, contrast 1, gain 1. */
  function curve(x, g) {
    let y = x;
    if (g.lift > 0) y = y + g.lift * (1 - y);
    else if (g.lift < 0) y = Math.max(0, (y + g.lift) / (1 + g.lift));
    if (g.gamma !== 1) y = Math.pow(y, 1 / g.gamma);
    if (g.light > 0) y = 1 - Math.pow(1 - y, 1 + 2 * g.light);
    else if (g.light < 0) y = Math.pow(y, 1 - 2 * g.light);
    if (g.contrast !== 1) y = y < 0.5 ? 0.5 * Math.pow(2 * y, g.contrast) : 1 - 0.5 * Math.pow(2 * (1 - y), g.contrast);
    return clamp01(y * g.gain);
  }

  // ── looks ─────────────────────────────────────────────────────────────────────────────────────────────────────────
  /** A look: where the palette goes (slots or null: the base's own) and every number of the grade. */
  const NEUTRAL = Object.freeze({ pal: null, hue: 0, sat: 1, light: 0, temp: 0, accent: 0, lift: 0, gamma: 1, gain: 1, contrast: 1, vignette: 0 });
  const NUMS = ['hue', 'sat', 'light', 'temp', 'accent', 'lift', 'gamma', 'gain', 'contrast', 'vignette'];
  const RANGE = {
    hue: [-180, 180],
    sat: [0, 2],
    light: [-0.5, 0.5],
    temp: [-1, 1],
    accent: [0, 1],
    lift: [-0.2, 0.2],
    gamma: [0.5, 2],
    gain: [0.5, 1.5],
    contrast: [0.5, 2],
    vignette: [0, 1],
  };
  const KEY_FIELDS = ['palette', 'hue', 'sat', 'light', 'temp', 'grade', 'accent'];
  const GRADE_FIELDS = ['lift', 'gamma', 'gain', 'contrast', 'vignette'];
  /** Named grades for `grade: '<name>'`. */
  const GRADES = {
    soft: { about: 'lifted blacks, gentle contrast: a matte, quiet picture', v: { lift: 0.06, contrast: 0.86, gain: 0.98 } },
    film: {
      about: 'a print look: a touch of lift, a firmer S-curve, a soft vignette',
      v: { lift: 0.03, gamma: 1.04, contrast: 1.14, vignette: 0.24 },
    },
    punch: { about: 'deep blacks, hard contrast, bright whites, a strong vignette', v: { lift: -0.02, contrast: 1.3, gain: 1.04, vignette: 0.4 } },
  };
  const isNeutral = L => !L.pal && NUMS.every(k => L[k] === NEUTRAL[k]);
  /** Two looks at k (numbers linearly, palettes slot by slot in OKLab; `base` stands in for a look without a palette). */
  function blendLooks(a, b, k, base) {
    const o = {};
    for (const n of NUMS) o[n] = lerp(a[n], b[n], k);
    o.pal =
      !a.pal && !b.pal
        ? null
        : k <= 0 && a.pal
          ? a.pal
          : k >= 1 && b.pal
            ? b.pal
            : base
              ? blendSlots(a.pal || base, b.pal || base, k)
              : k < 0.5
                ? a.pal
                : b.pal;
    return o;
  }

  /**
   * 'auto': the look at tension z (0…1), `release` (0…1) the share of the release after the peak.
   * Calm: cool, desaturated, soft (lifted blacks, low contrast). The peak: hot, saturated, contrasty, accent-heavy,
   * vignetted. The release: warm and light.
   */
  function autoLook(z, release = 0) {
    z = clamp01(z);
    const rise = {
      pal: null,
      hue: 0,
      temp: lerp(-1, 0.6, z),
      sat: lerp(0.5, 1.3, z),
      contrast: lerp(0.86, 1.3, z),
      lift: lerp(0.05, -0.012, z),
      gamma: 1,
      gain: lerp(0.97, 1.03, z),
      light: 0,
      accent: smoothstep(0.55, 1, z),
      vignette: lerp(0.08, 0.45, z),
    };
    const rel = { pal: null, hue: 0, temp: 0.75, sat: 1.05, contrast: 0.95, lift: 0.02, gamma: 1, gain: 1.02, light: 0.1, accent: 0, vignette: 0.06 };
    return blendLooks(rise, rel, clamp01(release), null);
  }

  // ── the script: compile, evaluate ─────────────────────────────────────────────────────────────────────────────────
  const wants = (v = videoOf()) => v && v.colorscript != null;
  /** The named palettes the page carries (build.py embeds palettes.json for a video with a colorscript). */
  const named = () => metaOf().palettes || {};
  function readPalette(p, at) {
    if (typeof p === 'string') {
      const list = named(),
        hit = list[p];
      if (!hit) {
        const have = Object.keys(list);
        throw new Error(
          `${at}.palette: no palette named ${quote(p)}${near(p, have)}${have.length ? ` (have: ${have.join(', ')})` : ''} — or write { paper, ink, accent, colors: [six colours] }`,
        );
      }
      return slotsOf(hit);
    }
    const s = slotsOf(p);
    if (!s) throw new Error(`${at}.palette: a name from palettes.json or { paper, ink, accent, colors: [six colours] } — got ${quote(p)}`);
    return s;
  }
  /** One key's look object → a look (throws one line naming the key and the field). */
  function readLook(spec, at) {
    if (!plain(spec)) throw new Error(`${at}: the look is an object { palette, hue, sat, light, temp, grade, accent } — got ${quote(spec)}`);
    const L = Object.assign({}, NEUTRAL);
    const numIn = (v, k, where) => {
      const [lo, hi] = RANGE[k];
      if (!num(v) || v < lo || v > hi) throw new Error(`${where}: a number from ${lo} to ${hi} — got ${quote(v)}`);
      return v;
    };
    for (const k of Object.keys(spec)) {
      if (!KEY_FIELDS.includes(k)) {
        const g = GRADE_FIELDS.includes(k) ? ` — ${k} belongs inside grade: { ${k}: … }` : near(k, KEY_FIELDS);
        throw new Error(`${at}: unknown field '${k}'${g} (a look takes ${KEY_FIELDS.join(', ')})`);
      }
    }
    if (spec.palette != null) L.pal = readPalette(spec.palette, at);
    for (const k of ['hue', 'sat', 'light', 'temp', 'accent']) if (spec[k] != null) L[k] = numIn(spec[k], k, `${at}.${k}`);
    const g = spec.grade;
    if (typeof g === 'string') {
      if (!GRADES[g])
        throw new Error(
          `${at}.grade: no grade ${quote(g)}${near(g, Object.keys(GRADES))} — the named grades are ${Object.keys(GRADES).join(', ')}; or write { lift, gamma, gain, contrast, vignette }`,
        );
      Object.assign(L, GRADES[g].v);
    } else if (plain(g)) {
      for (const k of Object.keys(g)) {
        if (!GRADE_FIELDS.includes(k))
          throw new Error(`${at}.grade: unknown field '${k}'${near(k, GRADE_FIELDS)} (a grade takes ${GRADE_FIELDS.join(', ')})`);
        L[k] = numIn(g[k], k, `${at}.grade.${k}`);
      }
    } else if (g != null)
      throw new Error(
        `${at}.grade: a named grade (${Object.keys(GRADES).join(', ')}) or { lift, gamma, gain, contrast, vignette } — got ${quote(g)}`,
      );
    return L;
  }
  /** The script as compiled: { auto: true } or { keys: [{ t, look, ease }] }. Throws one line on anything it cannot read. */
  function compile(v = videoOf()) {
    const spec = v.colorscript,
      D = R.DURATION;
    if (spec === 'auto') {
      const has = v.tension != null || (Array.isArray(v.scenes) && v.scenes.some(s => s && s.tension != null));
      if (!has)
        throw new Error(
          "colorscript: 'auto' follows the tension curve, and this video has none — add tension: 'rise-break-release' (or another arc, or points) next to scenes, or write the keys yourself: colorscript: [[time, { palette, temp, … }], …]",
        );
      return { auto: true };
    }
    if (typeof spec === 'string')
      throw new Error(
        `colorscript: ${quote(spec)} is not a script${near(spec, ['auto'])} — write 'auto' (the colour follows the tension curve) or keys [[time, { palette, hue, sat, light, temp, grade, accent }, ease], …]`,
      );
    if (!Array.isArray(spec) || !spec.length)
      throw new Error(`colorscript: 'auto' or keys [[time, { palette, hue, sat, light, temp, grade, accent }, ease], …] — got ${quote(spec)}`);
    const keys = [];
    spec.forEach((k, n) => {
      const at = `colorscript[${n}]`;
      if (!Array.isArray(k) || k.length < 2 || k.length > 3)
        throw new Error(`${at}: a key is [time, { look }] or [time, { look }, ease] — got ${quote(k)}`);
      let t;
      try {
        t = R.timeAt(k[0]);
      } catch (e) {
        throw new Error(`${at}: ${e.message}`);
      }
      if (!num(t) || t < -1e-6 || t > D + 1e-6)
        throw new Error(`${at}: ${quote(k[0])} is ${num(t) ? t.toFixed(3) + ' s' : t}, outside the video (0–${D} s)`);
      if (k[2] != null && !(typeof k[2] === 'string' && R.ease[k[2]] && k[2] !== 'spring'))
        throw new Error(
          `${at}: no ease ${quote(k[2])}${near(k[2], Object.keys(R.ease))} — use one of Reel.ease: ${Object.keys(R.ease)
            .filter(e => e !== 'spring')
            .join(', ')}`,
        );
      if (keys.length && t < keys[keys.length - 1].t - 1e-9)
        throw new Error(
          `${at}: ${quote(k[0])} (${t.toFixed(3)} s) comes before the key above it (${keys[keys.length - 1].t.toFixed(3)} s) — write the keys in time order`,
        );
      keys.push({ t, look: readLook(k[1], at), ease: k[2] || 'ioSine' });
    });
    return { keys };
  }
  let CACHE = { video: null, D: NaN, plan: null };
  function plan() {
    const v = videoOf();
    if (CACHE.video !== v || CACHE.D !== R.DURATION) CACHE = { video: v, D: R.DURATION, plan: wants(v) ? compile(v) : null };
    return CACHE.plan;
  }
  const active = () => !!plan();
  /** Where the release starts: the tension curve's (first) highest point → { t, v }. */
  function peakOf() {
    const pts = R.tension && R.tension.points ? R.tension.points() : [];
    let best = null;
    for (const p of pts) if (!best || p.v > best.v + 1e-12) best = p;
    return best || { t: Infinity, v: 1 };
  }
  /** The release share at T: 0 up to the peak, then how far the tension has fallen from it. */
  function releaseAt(T, z) {
    const pk = peakOf();
    return T > pk.t && pk.v > 0 ? clamp01((1.25 * (pk.v - z)) / pk.v) : 0; // fully released once 80 % of the peak has gone
  }
  /** Keys at T (base: the slots a key without a palette stands for). */
  function keysAt(keys, T, base, loop, D) {
    const n = keys.length;
    if (n === 1) return keys[0].look;
    if (loop && (T < keys[0].t || T >= keys[n - 1].t)) {
      const a = keys[n - 1],
        b = keys[0],
        span = b.t + D - a.t,
        x = T >= a.t ? T - a.t : T + D - a.t;
      return span > 1e-9 ? blendLooks(a.look, b.look, R.ease[b.ease](clamp01(x / span)), base) : b.look;
    }
    if (T <= keys[0].t) return keys[0].look;
    if (T >= keys[n - 1].t) return keys[n - 1].look;
    let k = 1;
    while (k < n - 1 && keys[k].t <= T) k++;
    const a = keys[k - 1],
      b = keys[k],
      span = b.t - a.t;
    return span <= 1e-9 ? b.look : blendLooks(a.look, b.look, R.ease[b.ease]((T - a.t) / span), base);
  }
  /** Reel.colorscript.at(T, base): the look at global T (NEUTRAL without a script). */
  function at(T, base) {
    const P = plan();
    if (!P) return NEUTRAL;
    T = +T || 0;
    if (P.auto) {
      const z = R.tension.at(T);
      return autoLook(z, releaseAt(T, z));
    }
    const loop = metaOf().loop === 'on',
      D = R.DURATION;
    return keysAt(P.keys, loop ? ((T % D) + D) % D : T, base, loop, D);
  }

  // ── the transform of a look over a base palette ─────────────────────────────────────────────────────────────────
  const N = 1024; // the tone curve's table: 10 bits in, a byte out
  const G = 9, // the residual lattice: G³ nodes over the sRGB cube
    SIGMA = 0.16; // how far a slot's residual reaches (sRGB units): the move stays local to the slot's colours
  /**
   * What the affine fit leaves of a palette move, as a smooth local correction: a G³ lattice of offsets (sRGB units, after
   * `post`, the matrices that follow the fit), each slot's residual spread around its colour with a Gaussian of SIGMA,
   * fading to nothing far from every slot. Read with trilinear interpolation (latticeAt).
   */
  function latticeOf(from, to, m1, post) {
    const res = from.map((f, j) => affine(m1, f).map((v, c) => to[j][c] - clamp01(v))),
      out = new Float32Array(G * G * G * 3),
      s2 = 2 * SIGMA * SIGMA;
    for (let b = 0, o = 0; b < G; b++)
      for (let g = 0; g < G; g++)
        for (let r = 0; r < G; r++, o += 3) {
          const q = [r / (G - 1), g / (G - 1), b / (G - 1)];
          let sum = 0;
          const acc = [0, 0, 0];
          from.forEach((f, j) => {
            const k = Math.exp(-((q[0] - f[0]) ** 2 + (q[1] - f[1]) ** 2 + (q[2] - f[2]) ** 2) / s2);
            sum += k;
            for (let c = 0; c < 3; c++) acc[c] += k * res[j][c];
          });
          const n = Math.max(1, sum),
            v = [acc[0] / n, acc[1] / n, acc[2] / n];
          for (let c = 0; c < 3; c++) out[o + c] = post[c * 4] * v[0] + post[c * 4 + 1] * v[1] + post[c * 4 + 2] * v[2];
        }
    return out;
  }
  /** The lattice's offset at an sRGB colour (trilinear). */
  function latticeAt(L, c) {
    const f = c.map(v => clamp01(v) * (G - 1)),
      i = f.map(v => Math.min(G - 2, Math.floor(v))),
      t = f.map((v, k) => v - i[k]),
      out = [0, 0, 0];
    for (let dz = 0; dz < 2; dz++)
      for (let dy = 0; dy < 2; dy++)
        for (let dx = 0; dx < 2; dx++) {
          const w = (dx ? t[0] : 1 - t[0]) * (dy ? t[1] : 1 - t[1]) * (dz ? t[2] : 1 - t[2]),
            o = (((i[2] + dz) * G + (i[1] + dy)) * G + (i[0] + dx)) * 3;
          if (w) for (let k = 0; k < 3; k++) out[k] += w * L[o + k];
        }
    return out;
  }
  /**
   * A look over the base slots → { m (3 × 4 in 0…1 units), lattice (a palette move's local correction, or null), g (the
   * curve's numbers), vignette, identity }. The palette move and the accent are fitted; hue, saturation and temperature
   * are exact matrices.
   */
  function transformOf(look, base) {
    if (isNeutral(look)) return { identity: true, m: IDENT, lattice: null, g: look, vignette: 0 };
    let m = IDENT,
      to = null;
    const acc = look.accent;
    if (base && (look.pal || acc > 0)) {
      to = (look.pal || base).map(c => c.slice());
      if (acc > 0) {
        // the accent and the slots of its hue (within 50°) are pushed toward full chroma
        const A = toLab(to[6]),
          ha = Math.atan2(A[2], A[1]);
        to.forEach((c, j) => {
          if (j === 7 || j === 8) return;
          const L = toLab(c),
            ch = Math.hypot(L[1], L[2]);
          if (ch < 0.02) return;
          let d = Math.abs(Math.atan2(L[2], L[1]) - ha);
          if (d > Math.PI) d = 2 * Math.PI - d;
          const w = j === 6 ? 1 : clamp01(1 - d / 0.87);
          if (!w) return;
          const k = 1 + 0.7 * acc * w;
          to[j] = fromLab([L[0], L[1] * k, L[2] * k]);
        });
      }
      m = fit(base, to);
    }
    const post = hueSat(look.sat * (1 + 0.15 * acc), look.hue),
      lattice = look.pal && base ? latticeOf(base, to, m, post) : null;
    return { identity: false, m: compose(post, m), lattice, g: look, vignette: look.vignette };
  }
  /** One colour through a transform (exact, no tables): what a pixel of that colour becomes. */
  function gradeColor(X, c) {
    if (X.identity) return c.slice();
    const v = affine(X.m, c);
    if (X.lattice) {
      const d = latticeAt(X.lattice, c);
      for (let k = 0; k < 3; k++) v[k] += d[k];
    }
    const wb = tempGains(X.g.temp);
    return v.map((x, k) => clamp01(curve(clamp01(x), X.g) * wb[k]));
  }

  // ── the pixel pass ───────────────────────────────────────────────────────────────────────────────────────────────
  const VL = 128; // vignette levels: the curve table carries one row per level (a step under half a percent of light)
  let TABLE = null; // { key, curve: Uint8Array(VL × N), level: Uint8Array(2048) } — rebuilt only when the numbers change
  const AXES = { w: 0, h: 0, dx: null, dy: null }; // the vignette's squared distances per column / row, per canvas size
  /** The tone curve as bytes, one row per vignette level, and the level for a squared distance from the centre (0…2 in 2048 steps). */
  function tablesOf(X) {
    const g = X.g,
      key = [g.lift, g.gamma, g.light, g.contrast, g.gain, g.temp, X.vignette].join('|');
    if (TABLE && TABLE.key === key) return TABLE;
    // one table per channel (the white balance differs), each with one row per vignette level: channel c, level r at (c · VL + r) · N
    const rows = X.vignette > 0 ? VL : 1,
      cu = new Uint8Array(3 * VL * N),
      wb = tempGains(g.temp),
      base = new Float64Array(N);
    for (let i = 0; i < N; i++) base[i] = curve(i / (N - 1), g);
    for (let c = 0; c < 3; c++)
      for (let r = 0; r < rows; r++) {
        const f = 1 - (X.vignette * 0.62 * r) / (VL - 1);
        for (let i = 0; i < N; i++) cu[(c * VL + r) * N + i] = Math.round(255 * clamp01(base[i] * wb[c]) * f);
      }
    const level = new Uint8Array(2048);
    if (rows > 1) for (let i = 0; i < 2048; i++) level[i] = Math.round((VL - 1) * smoothstep(0.32, 1.0, Math.sqrt((i / 2047) * 2) / Math.SQRT2));
    return (TABLE = { key, curve: cu, level });
  }
  function axesOf(w, h) {
    if (AXES.w === w && AXES.h === h) return AXES;
    const dx = new Float32Array(w),
      dy = new Float32Array(h),
      cx = w / 2,
      cy = h / 2;
    for (let x = 0; x < w; x++) dx[x] = (((x + 0.5 - cx) / cx) ** 2 * 2047) / 2;
    for (let y = 0; y < h; y++) dy[y] = (((y + 0.5 - cy) / cy) ** 2 * 2047) / 2;
    return Object.assign(AXES, { w, h, dx, dy });
  }
  // the lattice's cell and the position in it per byte value
  const LI = new Uint8Array(256),
    LT = new Float64Array(256);
  for (let v = 0; v < 256; v++) {
    const f = (v / 255) * (G - 1);
    LI[v] = Math.min(G - 2, Math.floor(f));
    LT[v] = f - LI[v];
  }
  // a direct-mapped cache of colours already graded in this pass (a painted ground repeats its colours): rgb + 1 → i | j << 10 | k << 20
  const HK = new Uint32Array(65536),
    HV = new Uint32Array(65536);
  /** The affine step as integer tables: per channel in, per channel out, 16 fractional bits (the offset and the rounding in the blue column). */
  const ITAB = new Int32Array(9 * 256);
  /** One colour through the integer affine tables and the lattice → its curve indices packed i | j << 10 | k << 20. */
  function indicesOf(r, g, b, it, LA, LS) {
    let i = it[r] + it[256 + g] + it[512 + b],
      j = it[768 + r] + it[1024 + g] + it[1280 + b],
      k = it[1536 + r] + it[1792 + g] + it[2048 + b];
    if (LA) {
      // a palette move's local correction: trilinear in the lattice, in the curve's index units (16 fractional bits)
      const ir = LI[r],
        ig = LI[g],
        ib = LI[b],
        tr = LT[r],
        tg = LT[g],
        tb = LT[b];
      let a0 = 0,
        a1 = 0,
        a2 = 0;
      for (let c = 0; c < 8; c++) {
        const ox = c & 1,
          oy = (c >> 1) & 1,
          oz = c >> 2,
          wgt = (ox ? tr : 1 - tr) * (oy ? tg : 1 - tg) * (oz ? tb : 1 - tb),
          q = (((ib + oz) * G + ig + oy) * G + ir + ox) * 3;
        a0 += wgt * LA[q];
        a1 += wgt * LA[q + 1];
        a2 += wgt * LA[q + 2];
      }
      i += Math.round(a0 * LS);
      j += Math.round(a1 * LS);
      k += Math.round(a2 * LS);
    }
    const top = N - 1;
    i >>= 16;
    j >>= 16;
    k >>= 16;
    i = i < 0 ? 0 : i > top ? top : i;
    j = j < 0 ? 0 : j > top ? top : j;
    k = k < 0 ? 0 : k > top ? top : k;
    return i | (j << 10) | (k << 20);
  }
  /**
   * Grade RGBA bytes in place over the rows [y0, y1) of a w × h image (the whole frame by default). Integer arithmetic
   * only: the same pixels always become the same pixels. A run of equal pixels (a flat ground) is looked up once, and a
   * colour met before in this pass comes from a small cache.
   */
  function gradePixels(data, w, h, X, y0 = 0, y1 = h) {
    if (X.identity) return;
    const T = tablesOf(X),
      cu = T.curve,
      lv = T.level,
      m = X.m,
      F = 65536,
      it = ITAB;
    for (let c = 0; c < 3; c++)
      for (let v = 0; v < 256; v++) {
        const s = ((N - 1) * v) / 255;
        it[(c * 3 + 0) * 256 + v] = Math.round(m[c * 4] * s * F);
        it[(c * 3 + 1) * 256 + v] = Math.round(m[c * 4 + 1] * s * F);
        it[(c * 3 + 2) * 256 + v] = Math.round((m[c * 4 + 2] * s + m[c * 4 + 3] * (N - 1) + 0.5) * F);
      }
    const px = new Int32Array(data.buffer, data.byteOffset, (data.length / 4) | 0), // little-endian: 0xAABBGGRR (int32: no heap numbers)
      vg = X.vignette > 0,
      A = vg ? axesOf(w, h) : null,
      DX = vg ? A.dx : null,
      LA = X.lattice,
      LS = (N - 1) * F,
      CG = VL * N, // the green and blue channels' tables
      CB = 2 * VL * N,
      hk = HK,
      hv = HV;
    hk.fill(0); // the colour cache holds this transform's answers only
    let last = -1,
      lastO = -1,
      out = 0;
    for (let y = y0; y < y1; y++) {
      const ry = vg ? A.dy[y] : 0;
      let p = y * w;
      for (let x = 0; x < w; x++, p++) {
        const v = px[p],
          o = vg ? lv[(DX[x] + ry) | 0] * N : 0;
        if (v !== last || o !== lastO) {
          const rgb = v & 0xffffff,
            slot = Math.imul(rgb, -1640531535) >>> 16; // 0x9e3779b1 as an int32: Fibonacci hashing
          let ijk = hv[slot];
          if (hk[slot] !== rgb + 1) {
            ijk = indicesOf(v & 255, (v >>> 8) & 255, (v >>> 16) & 255, it, LA, LS);
            hk[slot] = rgb + 1;
            hv[slot] = ijk;
          }
          out = (v & -16777216) | (cu[CB + o + (ijk >>> 20)] << 16) | (cu[CG + o + ((ijk >>> 10) & 1023)] << 8) | cu[o + (ijk & 1023)];
          last = v;
          lastO = o;
        }
        px[p] = out;
      }
    }
  }

  // ── readability: the layout QA's contrast measure, on bytes ──────────────────────────────────────────────────────
  const LIN = new Float64Array(256);
  for (let v = 0; v < 256; v++) LIN[v] = s2l(v / 255);
  const HIST = new Uint32Array(1024);
  /**
   * The contrast of a box as the layout QA measures it (sheet.py LAYOUT_JS): with a known ink colour [r, g, b] (bytes),
   * the ink against the median of the pixels clearly not ink; else (a title, a plated label) the 3rd against the 97th
   * percentile of the box. `px(i)` → [r, g, b] reads pixel i of the box (row-major, bw wide). null when the box has too
   * little to read.
   */
  function contrastOf(px, n, ink) {
    HIST.fill(0);
    let count = 0;
    for (let i = 0; i < n; i++) {
      const c = px(i);
      if (ink) {
        const d = Math.abs(c[0] - ink[0]) + Math.abs(c[1] - ink[1]) + Math.abs(c[2] - ink[2]);
        if (d <= 150) continue;
      }
      const l = 0.2126 * LIN[c[0]] + 0.7152 * LIN[c[1]] + 0.0722 * LIN[c[2]];
      HIST[Math.min(1023, (l * 1023 + 0.5) | 0)]++;
      count++;
    }
    if (ink ? count < 40 : count < 16) return null;
    const pct = q => {
      const want = Math.floor(count * q);
      let acc = 0;
      for (let b = 0; b < 1024; b++) if ((acc += HIST[b]) > want) return b / 1023;
      return 1;
    };
    if (ink) return ratio(0.2126 * LIN[ink[0]] + 0.7152 * LIN[ink[1]] + 0.0722 * LIN[ink[2]], pct(0.5));
    return ratio(pct(0.03), pct(0.97));
  }
  const MIN = 3, // the layout QA's minimum
    AIM = 3.3, // what a clamp aims for: the texture pass and the antialiasing still take a little
    STEPS = [0.8, 0.6, 0.4, 0.2, 0];
  /**
   * The strength the grade may keep over one text box: 1 when it reads after the grade (or the grade did not take
   * contrast from it); else the largest of 0.8 … 0 at which it reads (3.3 : 1, or as well as it did before the grade).
   * measure(s) → the box's contrast with the grade at strength s. → { k, before, after, at }.
   */
  function clampOf(measure) {
    const before = measure(0),
      after = measure(1);
    if (before == null || after == null || after >= AIM || after >= before - 0.05) return { k: 1, before, after, at: after };
    const goal = Math.min(AIM, before);
    for (const s of STEPS) {
      const c = measure(s);
      if (c != null && c >= goal - 1e-9) return { k: s, before, after, at: c };
    }
    return { k: 0, before, after, at: before };
  }

  // ── the frame: grade, measure the text, pull back where it must, report ──────────────────────────────────────────
  const FEATHER = 28; // frame px over which a clamp's strength returns to the full grade
  let CLAMPS = [];
  // a palette object → its slots, once: the transform cache below knows a base by identity
  const SLOTMEMO = new WeakMap();
  const slotsOnce = p => {
    if (!plain(p)) return null;
    if (!SLOTMEMO.has(p)) SLOTMEMO.set(p, slotsOf(p));
    return SLOTMEMO.get(p);
  };
  const baseSlots = () => {
    const st = R.internals && R.internals.activeStyle ? R.internals.activeStyle() : null;
    return slotsOnce(st && st.palette) || slotsOnce(R.palette) || null;
  };
  let XCACHE = { T: NaN, base: null, X: null };
  /** The transform at global T over the palette of the style that paints now (one entry: a frame asks many times). */
  function transformAt(T) {
    const base = baseSlots();
    if (XCACHE.T === T && XCACHE.base === base && XCACHE.X) return XCACHE.X;
    const X = transformOf(at(T, base), base);
    XCACHE = { T, base, X };
    return X;
  }
  const bytes = c => c.map(v => Math.round(clamp01(v) * 255));
  /** The outro's fade to the page colour at clock time t, as engine.js paints it after everything (0 in a loop). */
  function fadeAt(t) {
    const m = metaOf();
    if (m.loop === 'on') return 0;
    const D = R.DURATION,
      f = R.prog(t, D - (m.outro == null ? 0.45 : +m.outro), D);
    return f > 0 ? R.smooth(f) : 0;
  }
  function post(ctx, F) {
    CLAMPS = [];
    const X = transformAt(F.T);
    if (X.identity) return; // a neutral look: the frame stays exactly as drawn
    const cv = ctx.canvas,
      w = cv.width,
      h = cv.height,
      k = w / R.W,
      img = ctx.getImageData(0, 0, w, h),
      d = img.data;
    // the text of this frame (the layout QA's items; modules ask the engine to collect them: qa.always)
    const items = (R.qa.items || []).filter(it => (it.kind === 'text' || it.kind === 'title') && it.w > 0 && it.h > 0);
    const boxes = [];
    for (const it of items) {
      const x0 = Math.max(0, Math.floor(it.x * k)),
        y0 = Math.max(0, Math.floor(it.y * k)),
        x1 = Math.min(w, Math.ceil((it.x + it.w) * k)),
        y1 = Math.min(h, Math.ceil((it.y + it.h) * k));
      if (x1 - x0 < 4 || y1 - y0 < 4) continue;
      const f = Math.ceil(FEATHER * k),
        e = { x0: Math.max(0, x0 - f), y0: Math.max(0, y0 - f), x1: Math.min(w, x1 + f), y1: Math.min(h, y1 + f) };
      const ew = e.x1 - e.x0,
        keep = new Uint8ClampedArray(ew * (e.y1 - e.y0) * 4);
      for (let y = e.y0; y < e.y1; y++) keep.set(d.subarray((y * w + e.x0) * 4, (y * w + e.x1) * 4), (y - e.y0) * ew * 4);
      boxes.push({ it, x0, y0, x1, y1, e, ew, keep, f });
    }
    gradePixels(d, w, h, X);
    const fa = fadeAt(F.t),
      fb = bytes(rgbOf(metaOf().bg || '#000000'));
    const strength = [];
    for (const b of boxes) {
      const { it, x0, y0, x1, y1, e, ew, keep } = b,
        bw = x1 - x0,
        n = bw * (y1 - y0),
        ink0 = it.kind === 'text' && typeof it.color === 'string' && !it.plate ? rgbOf(it.color) : null,
        ink1 = ink0 ? gradeColor(X, ink0) : null,
        c = [0, 0, 0];
      // what the viewer sees: the box at grade strength s, under the outro's fade to the page colour (painted after the grade)
      const fade = (v, ch) => (fa > 0 ? (v * (1 - fa) + fb[ch] * fa + 0.5) | 0 : v);
      const box = s => i => {
        const x = x0 + (i % bw),
          y = y0 + ((i / bw) | 0),
          p = (y * w + x) * 4,
          q = ((y - e.y0) * ew + (x - e.x0)) * 4;
        for (let ch = 0; ch < 3; ch++) c[ch] = fade((keep[q + ch] + (d[p + ch] - keep[q + ch]) * s + 0.5) | 0, ch);
        return c;
      };
      const measure = s => {
        const ink = ink0 ? bytes(ink0.map((v, q) => lerp(v, ink1[q], s))) : null, // the ink as the layout QA reads it: it.color, unfaded
          got = contrastOf(box(s), n, ink);
        // a ground the ink measure cannot find (everything within reach of the ink: washed out) is read as lettering
        return got == null && ink ? contrastOf(box(s), n, null) : got;
      };
      const r = clampOf(measure);
      if (ink0) it.color = hexOf(ink0.map((v, q) => lerp(v, ink1[q], r.k))); // the colour the text is now drawn in: the QA reads it
      if (r.k < 1) {
        it.grade = { k: r.k, contrast: [+(r.after || 0).toFixed(2), +(r.at || 0).toFixed(2)], before: +(r.before || 0).toFixed(2) };
        CLAMPS.push({
          scene: it.scene,
          kind: it.kind,
          text: it.text || null,
          k: r.k,
          before: it.grade.before,
          graded: it.grade.contrast[0],
          kept: it.grade.contrast[1],
        });
        strength.push(b);
        b.k = r.k;
      }
    }
    if (strength.length) {
      // per pixel the strongest pull-back of every clamp that reaches it: its strength inside the box, back to 1 over the
      // feather; then each such pixel once, between its drawn and its graded value
      const U = strength.reduce(
          (u, b) => ({ x0: Math.min(u.x0, b.e.x0), y0: Math.min(u.y0, b.e.y0), x1: Math.max(u.x1, b.e.x1), y1: Math.max(u.y1, b.e.y1) }),
          { x0: w, y0: h, x1: 0, y1: 0 },
        ),
        uw = U.x1 - U.x0,
        S = new Float32Array(uw * (U.y1 - U.y0)).fill(1);
      for (const b of strength)
        for (let y = b.e.y0; y < b.e.y1; y++)
          for (let x = b.e.x0; x < b.e.x1; x++) {
            const dx = x < b.x0 ? b.x0 - x : x >= b.x1 ? x - b.x1 + 1 : 0,
              dy = y < b.y0 ? b.y0 - y : y >= b.y1 ? y - b.y1 + 1 : 0,
              s = b.k + (1 - b.k) * smoothstep(0, 1, b.f > 0 ? Math.min(1, Math.hypot(dx, dy) / b.f) : dx || dy ? 1 : 0),
              o = (y - U.y0) * uw + (x - U.x0);
            if (s < S[o]) S[o] = s;
          }
      for (const b of strength)
        for (let y = b.e.y0; y < b.e.y1; y++)
          for (let x = b.e.x0; x < b.e.x1; x++) {
            const o = (y - U.y0) * uw + (x - U.x0),
              s = S[o];
            if (s >= 1) continue; // full grade, or already done (marked 2)
            const p = (y * w + x) * 4,
              q = ((y - b.e.y0) * b.ew + (x - b.e.x0)) * 4;
            for (let ch = 0; ch < 3; ch++) d[p + ch] = (b.keep[q + ch] + (d[p + ch] - b.keep[q + ch]) * s + 0.5) | 0;
            S[o] = 2;
          }
    }
    ctx.putImageData(img, 0, 0);
  }

  // ── S.ink: re-derived per frame ──────────────────────────────────────────────────────────────────────────────────
  let INK = { T: NaN, base: null, memo: new Map() };
  /**
   * The ink a scene draws with at its time: as the style says, unless the grade would carry it toward the ground — then
   * darkened (a dark ink) or lightened (a light one) in sixteenth steps until the graded ink is as deep as the authored one.
   */
  function inkFor(c, S) {
    if (!active() || typeof c !== 'string') return c;
    const T = S.T,
      X = transformAt(T);
    if (X.identity) return c;
    if (INK.T !== T || INK.base !== XCACHE.base) INK = { T, base: XCACHE.base, memo: new Map() };
    let v = INK.memo.get(c);
    if (v === undefined) INK.memo.set(c, (v = deriveInk(c, X)));
    return v;
  }
  function deriveInk(c, X) {
    const src = rgbOf(c),
      L0 = toLab(src)[0],
      dark = L0 < 0.6,
      Lg = toLab(gradeColor(X, src))[0];
    if (dark ? Lg <= L0 + 0.005 : Lg >= L0 - 0.005) return c;
    const to = dark ? [0, 0, 0] : [1, 1, 1];
    for (let s = 1; s <= 16; s++) {
      const cand = blendLab(src, to, s / 16),
        L = toLab(gradeColor(X, cand))[0];
      if (dark ? L <= L0 + 0.005 : L >= L0 - 0.005) return hexOf(cand);
    }
    return hexOf(to);
  }

  /** What the tool draws: the look at T and the palette slots before and after it. */
  function describe(T) {
    const I = R.internals,
      i = R.sceneAt(T),
      st = I && I.styleOf ? I.styleOf(i, T - R.SCENE_STARTS[i]) : null, // the world that shows most of the frame at T
      base = slotsOnce(st && st.palette) || baseSlots(),
      look = at(T, base),
      X = transformOf(look, base),
      r3 = v => +v.toFixed(3);
    const out = { T, tension: R.tension ? r3(R.tension.at(T)) : 0.5, look: {} };
    for (const n of NUMS) out.look[n] = r3(look[n]);
    if (base) {
      out.base = base.map(hexOf);
      out.target = (look.pal || base).map(hexOf);
      out.graded = base.map(c => hexOf(gradeColor(X, c)));
    }
    return out;
  }

  const api = {
    at,
    active,
    describe,
    clamps: () => CLAMPS.map(c => Object.assign({}, c)),
    plan: () => plan(),
    compile,
    autoLook,
    blendLooks,
    blendLab,
    blendSlots,
    slotsOf,
    fit,
    compose,
    affine,
    hueSat,
    curve,
    transformOf,
    gradeColor,
    gradePixels,
    contrastOf,
    clampOf,
    deriveInk,
    toLab,
    fromLab,
    hexOf,
    rgbOf,
    NEUTRAL,
    GRADES,
    SLOTS,
  };
  const def = R.extend({
    id: 'colorscript',
    order: 97, // the last post hook: after the tracks' hud (30) and the time warp's tape (95)
    about:
      "the colour script — `colorscript: 'auto'` (the colour follows the tension curve: calm cool and soft, the peak hot and contrasty, the release warm and light) or keys [[time, { palette, hue, sat, light, temp, grade, accent }, ease], …]: palette slots blended in OKLab and a grade (lift, gamma, gain, contrast, temperature, vignette) on the drawn frame; S.ink re-derived per frame, a label that would drop under 3 : 1 has the grade pulled back over it (reported), the captions keep their chip",
    keys: { video: ['colorscript'] },
    boot() {
      CACHE = { video: null, D: NaN, plan: null };
      XCACHE = { T: NaN, base: null, X: null };
      INK = { T: NaN, base: null, memo: new Map() };
      CLAMPS = [];
      const on = active();
      if (R.qa) R.qa.always = on; // the post pass reads where the text of every frame is, also outside the layout QA
      if (R.colorHooks) R.colorHooks.ink = on ? inkFor : null;
    },
    post(ctx, F) {
      if (active()) post(ctx, F);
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
    /** record.py's scene cache: every frame follows the whole script ('' without one). */
    fingerprint() {
      const P = plan();
      if (!P) return '';
      return P.auto
        ? '|colorscript:auto'
        : `|colorscript:${JSON.stringify(P.keys.map(k => [+k.t.toFixed(6), k.ease, NUMS.map(n => k.look[n]), k.look.pal ? k.look.pal.map(hexOf) : null]))}`;
    },
    catalog: [
      {
        title: "Colour script (`colorscript: 'auto'` next to `scenes` — it follows the tension curve — or keys `[[time, { … }, ease], …]`)",
        columns: ['field', 'range', 'what it does'],
        rows: [
          [
            'palette',
            'a palettes.json name',
            "where the style's palette slots go (six colours, accent, ink, paper), each blended in OKLab between keys; without it the style's own (a world's own)",
          ],
          ['hue', '−180…180', 'degrees the whole picture turns'],
          ['sat', '0…2', 'chroma × (1 as authored)'],
          ['light', '−0.5…0.5', 'darker … lighter mid-tones'],
          ['temp', '−1…1', 'cool (blue) … warm (amber)'],
          ['accent', '0…1', 'the accent and the slots of its hue pushed to full chroma, the picture a little richer'],
          [
            'grade',
            `{ ${GRADE_FIELDS.join(', ')} } or ${Object.keys(GRADES)
              .map(g => `'${g}'`)
              .join(' ')}`,
            'lift −0.2…0.2 · gamma 0.5…2 · gain 0.5…1.5 · contrast 0.5…2 (an S-curve) · vignette 0…1; ' +
              Object.keys(GRADES)
                .map(g => `${g}: ${GRADES[g].about}`)
                .join('; '),
          ],
          [
            'auto',
            "colorscript: 'auto'",
            'calm (low tension): cool, desaturated, soft · the peak: hot, saturated, contrasty, accent-heavy, vignetted · the release after the peak: warm and light',
          ],
        ],
      },
    ],
  });
  for (const k of Object.keys(api)) if (!(k in def)) def[k] = api[k];
  R.colorscript = def;
})(typeof window !== 'undefined' ? window : globalThis);
