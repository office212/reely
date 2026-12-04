/*!
 * styles/_cast.js — the realistic cast: people and animals with faces that hold up in close-up (loaded by realistic.js)
 * ─────────────────────────────────────────────────────────────────────────────
 *   man · woman · elder · child · dog · cat · horse        shot: { subject: 'woman', … } or 'woman on studio, portrait'
 *
 * Every member is sculpted in code at init (Reel.real.sculpt: soft primitives → one signed distance field → a smooth
 * mesh), deterministically, and cached per spec: the same options give the same vertices. A person is two meshes, a
 * body and a head; the head is meshed on a finer grid (about 6 mm in a close-up) with a real mouth (a slit into a dark
 * cavity, teeth behind it), eye sockets, lids, lashes, and the eyeballs of styles/_models.js.
 *
 * THE FACIAL RIG. Every human head carries named blendshapes (morph targets computed as deformation fields over the
 * head's vertices, so they work on any topology the sculptor makes):
 *   jawOpen mouthClose mouthWide mouthRound mouthFV mouthTeeth smile browUp browDown squint      (morph targets)
 *   blinkL blinkR                                                                                  (the lids)
 * driven, all as pure functions of the scene time, by
 *   options.lips: true        the scene's say, through modules/kinetic.js's viseme track (the voice's level and colour
 *                             with recorded narration, the letters without), refined with consonant shapes (f v → FV,
 *                             s t d z n ch j → teeth) and smoothed over ±50 ms (coarticulation)
 *   automatic blinks          seeded per subject, 2–5 s apart, now and then a double blink (options.blink: false: none)
 *   options.act: 'auto'       expressions from modules/kinetic.js's acting rules (think, wow, wave, point, count)
 *   options.face              a held expression { smile: 0.4, browUp: 0.2, … } or keys [[time, { … }], …]
 *   options.gaze              'camera' (default: the eyes find the lens) · 'away' · [x, y] (head-relative, −1…1)
 *
 * OPTIONS of a person: { tone, age, build, hair, outfit, eyes, lips, act, face, gaze, blink, beard }
 *   tone    porcelain fair light medium olive tan brown dark deep, or a hex colour
 *   age     a number of years (default by member: man 34, woman 31, elder 74, child 8) — it greys the hair and ages the face
 *   build   slim · average · heavy, or 0…1
 *   hair    short · long · bob · bun · curly · buzz · bald, or a groom spec { style, color, length, curl }
 *   outfit  casual · shirt · dress · coat · tee, or { top, bottom, shoes, dress: true, sleeves: 'long' | 'short' }
 *   eyes    brown hazel green blue grey amber, or a hex colour
 * OPTIONS of an animal: { color, eyes, coat (fur length ×), mood: 'calm' | 'happy' (a dog's tail) }
 *
 * Hair and skin come from Reel.real.hair.groom(mesh, spec) and Reel.real.skin.material(opts) when the hair & skin library
 * is loaded; until it is, the stubs below give the same call signatures (fur shells and the physical skin material).
 *
 * Pure parts (unit-tested without a browser): Reel.real.cast.{ humanSpec, headParts, bodyParts, animalParts,
 * visemeWeights, consonantAt, blinkAt, expressionAt, faceAt, RIG }.
 */
(function (R) {
  'use strict';
  const REAL = (R.real = R.real || {});
  for (const k of ['subjects', 'sets', 'lights', 'particles', 'moves', 'looks']) REAL[k] = REAL[k] || {};
  REAL.subject = REAL.subject || ((name, def) => ((REAL.subjects[name] = Object.assign({ name }, def)), def));
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)),
    lerp = (a, b, k) => a + (b - a) * k,
    sm = (a, b, x) => {
      const k = clamp((x - a) / (b - a));
      return k * k * (3 - 2 * k);
    },
    PI = Math.PI;

  // ── the palette of people ──────────────────────────────────────────────
  const TONES = { porcelain: '#f2d6c6', fair: '#eac3a6', light: '#ddb090', medium: '#c69a7d', olive: '#b38865', tan: '#a6744d', brown: '#8a5a3c', dark: '#64402a', deep: '#43291b' };
  const HAIR = { black: '#141010', brown: '#3a281c', chestnut: '#5b3421', auburn: '#6f2e1b', blonde: '#b4915e', red: '#8c3b1d', grey: '#8f8c87', white: '#d8d4cc' };
  const EYES = { brown: '#5a3b24', hazel: '#6e5a2c', green: '#4d6a3a', blue: '#4b7099', grey: '#6c7a84', amber: '#a66f1f' };
  const OUTFITS = {
    casual: { top: '#3d5a73', bottom: '#2b2f38', shoes: '#1d1a18', sleeves: 'long' },
    shirt: { top: '#e9e4da', bottom: '#2f3440', shoes: '#211a16', sleeves: 'long' },
    tee: { top: '#d9a02b', bottom: '#3b5f8a', shoes: '#e8e4dc', sleeves: 'short' },
    dress: { top: '#7a2e3a', dress: true, shoes: '#2a1d18', sleeves: 'short' },
    coat: { top: '#6b5a45', bottom: '#3f3f44', shoes: '#241c16', sleeves: 'long', coat: true },
  };
  const MEMBERS = {
    man: { sex: 0, age: 34, hair: 'short', outfit: 'casual', tone: 'medium', eyes: 'brown', beard: 0.35, hairColor: 'brown' },
    woman: { sex: 1, age: 31, hair: 'long', outfit: 'dress', tone: 'light', eyes: 'hazel', beard: 0, hairColor: 'chestnut' },
    elder: { sex: 0, age: 74, hair: 'short', outfit: 'coat', tone: 'fair', eyes: 'blue', beard: 0.15, hairColor: 'white' },
    child: { sex: 0.5, age: 8, hair: 'bob', outfit: 'tee', tone: 'tan', eyes: 'brown', beard: 0, hairColor: 'black' },
  };
  const colour = (v, table, dflt) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : table[v] || table[dflt] || dflt);
  const hexRGB = c => {
    const n = parseInt(c.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  const toHex = rgb => '#' + rgb.map(v => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('');
  const mixHex = (a, b, k) => toHex(hexRGB(a).map((v, i) => lerp(v, hexRGB(b)[i], k)));

  /**
   * The resolved spec of a cast human: every option turned into numbers and colours. Pure; its JSON is the cache key of
   * the meshes. kind: man | woman | elder | child.
   */
  function humanSpec(kind, o = {}) {
    const M = MEMBERS[kind] || MEMBERS.man,
      age = typeof o.age === 'number' ? clamp(o.age, 3, 95) : M.age,
      child = age < 14,
      build = typeof o.build === 'number' ? clamp(o.build) : { slim: 0.15, average: 0.45, heavy: 0.85 }[o.build] ?? 0.45,
      sex = o.sex === 'female' ? 1 : o.sex === 'male' ? 0 : M.sex,
      hairIn = typeof o.hair === 'object' && o.hair ? o.hair : { style: o.hair || M.hair },
      grey = clamp((age - 45) / 30),
      hairColor = colour(hairIn.color, HAIR, mixHex(HAIR[M.hairColor], HAIR.grey, grey * 0.9)),
      outfitIn = typeof o.outfit === 'object' && o.outfit ? Object.assign({}, OUTFITS[o.outfit.base] || OUTFITS[M.outfit], o.outfit) : OUTFITS[o.outfit] || OUTFITS[M.outfit],
      H = child ? lerp(0.98, 1.55, clamp((age - 3) / 11)) : sex > 0.5 ? 1.66 : 1.78,
      heads = child ? lerp(5, 6.6, clamp((age - 3) / 11)) : 7.6;
    return {
      kind,
      sex,
      age,
      child,
      build,
      H: +(H - (age > 65 ? 0.05 : 0)).toFixed(3),
      hh: +(H / heads).toFixed(4),
      width: child ? 0.7 : sex > 0.5 ? 0.92 : 1,
      skin: colour(o.tone, TONES, M.tone),
      eyes: colour(o.eyes, EYES, M.eyes),
      hair: { style: hairIn.style || M.hair, color: hairColor, length: hairIn.length == null ? 1 : +hairIn.length, curl: hairIn.curl == null ? (hairIn.style === 'curly' ? 1 : 0) : +hairIn.curl },
      outfit: Object.assign({ top: '#556070', bottom: '#2b2f38', shoes: '#1d1a18', sleeves: 'long' }, outfitIn),
      beard: o.beard == null ? M.beard : o.beard === true ? 0.7 : +o.beard || 0,
      stoop: age > 65 ? clamp((age - 65) / 25) : 0,
    };
  }

  // ── the head (face units: chin ≈ 0.655, crown ≈ 1.45; the bust of _models.js's `face`, made to move) ──────────────
  const MOUTH = { y: 0.821, z: 0.335, w: 0.075 }; // the line between the lips, its depth, half its width
  const JAW = [0, 0.985, -0.02]; // the jaw's hinge
  const EYE = { x: 0.105, y: 1.056, z: 0.252, r: 0.045 };
  /** The sculpture of a head for a spec: { parts, min, max }. Pure. */
  function headParts(sp, opt = {}) {
    const f = sp.sex,
      kid = sp.child ? 1 : 0,
      old = clamp((sp.age - 50) / 30),
      b = sp.build,
      skin = sp.skin,
      lip = mixHex(mixHex(skin, '#9e4f55', 0.45), '#000000', 0.08 + old * 0.05),
      hair = sp.hair.color,
      sk = 1 + kid * 0.07, // a child's cranium is large against the face
      fc = 1 - kid * 0.1,
      parts = [
        { s: 'ell', at: [0, 1.14 + kid * 0.02, -0.03], r: [0.275 * sk, 0.31 * sk, 0.32 * sk], color: skin }, // skull
        { s: 'ell', at: [0, 0.97, 0.06], r: [(0.235 - f * 0.02) * fc + b * 0.015, 0.27 * fc, 0.25 * fc], color: skin, k: 0.1 }, // face mass
        { s: 'ell', at: [0, 0.79 - old * 0.012, 0.1], r: [(0.19 - f * 0.03 - kid * 0.03 + b * 0.025) * (1 + old * 0.04), 0.13 * fc - f * 0.01, 0.18], color: skin, k: 0.09 }, // jaw
        { s: 'sph', at: [0, 0.725 + kid * 0.02, 0.21], r: 0.07 - f * 0.01 - kid * 0.012, color: skin, k: 0.07 }, // chin
        { s: 'ell', at: [0.15 - f * 0.01, 0.97, 0.17], r: [0.09 + b * 0.01 - f * 0.008, 0.08, 0.09 + kid * 0.01], color: skin, k: 0.09, mirror: true }, // cheekbones
        { s: 'ell', at: [0.1, 1.125 + f * 0.006, 0.25], r: [0.1, 0.03 - f * 0.008 - kid * 0.008, 0.055], color: skin, k: 0.05, mirror: true, rot: [0, 0, -0.1] }, // brow ridge
        { s: 'cap', at: [0, 1.09, 0.285], to: [0, 0.955 + kid * 0.012, 0.385 - kid * 0.025], r: [0.032 - kid * 0.006, 0.044 - f * 0.004 + old * 0.004], color: skin, k: 0.05 }, // nose bridge → tip
        { s: 'sph', at: [0, 0.94 + kid * 0.012, 0.375 - kid * 0.025], r: (0.046 - f * 0.008 - kid * 0.01) * (1 + old * 0.1), color: skin, k: 0.03 },
        { s: 'sph', at: [0.04 - f * 0.005, 0.932 + kid * 0.012, 0.335 - kid * 0.02], r: 0.03 - f * 0.004 - kid * 0.006, color: skin, k: 0.03, mirror: true }, // nostril wings
        { s: 'ell', at: [0.024, 0.918 + kid * 0.012, 0.36 - kid * 0.02], r: [0.011, 0.006, 0.012], cut: true, k: 0.008, mirror: true }, // nostrils
        { s: 'ell', at: [EYE.x, EYE.y + 0.002, 0.3], r: [0.052, 0.03, 0.05], cut: true, k: 0.03, mirror: true }, // eye sockets
        { s: 'ell', at: [0, 0.84, 0.3], r: [0.082 - kid * 0.01, 0.02 + f * 0.004 - old * 0.004, 0.04], color: lip, k: 0.025, blend: 0.012 }, // upper lip
        { s: 'ell', at: [0, 0.801, 0.297], r: [0.072 - kid * 0.01, 0.026 + f * 0.004 - old * 0.005, 0.042], color: lip, k: 0.025, blend: 0.012 }, // lower lip
        { s: 'ell', at: [0, MOUTH.y, 0.31], r: [MOUTH.w - kid * 0.01, 0.0085, 0.07], cut: true, k: 0.008 }, // the mouth: a slit…
        { s: 'ell', at: [0, MOUTH.y - 0.006, 0.225], r: [0.062, 0.03, 0.06], cut: true, k: 0.02 }, // …into a cavity
        { s: 'ell', at: [0, MOUTH.y - 0.004, 0.24], r: [0.07, 0.04, 0.075], color: '#2a1012', paint: 0.96, blend: 0.01 }, // dark inside
        { s: 'ell', at: [0.285 * sk, 1.03, -0.02], r: [0.03, 0.08 * (1 + old * 0.15), 0.05], color: skin, k: 0.03, mirror: true, rot: [0, -0.35, 0] }, // ears
        { s: 'cap', at: [0, 0.8, -0.04], to: [0, 0.45, -0.06], r: [0.15 - f * 0.015, 0.165 - f * 0.015], color: skin, k: 0.09 }, // neck
        { s: 'box', at: [0, 0.2, 0], r: [1, 0.25, 1], round: 0, cut: true, k: 0.02 }, // cut under the neck (inside the body)
        { s: 'ell', at: [0.15, 0.92, 0.24], r: [0.07, 0.06, 0.05], color: mixHex(skin, '#c9606a', 0.35), paint: 0.3 + f * 0.1 + kid * 0.1, blend: 0.06, mirror: true }, // warmth in the cheeks
        { s: 'ell', at: [0, 1.04, 0.37], r: [0.04, 0.06, 0.04], color: mixHex(skin, '#c9606a', 0.2), paint: 0.25, blend: 0.04 }, // and the nose
        { s: 'ell', at: [EYE.x, EYE.y - 0.03, 0.27], r: [0.05, 0.02, 0.04], color: mixHex(skin, '#5a3a4a', 0.25), paint: 0.25 + old * 0.2, blend: 0.03, mirror: true }, // under the eyes
      ];
    if (old > 0)
      parts.push(
        { s: 'ell', at: [0.14, 0.775, 0.15], r: [0.05, 0.04, 0.05], color: skin, k: 0.06, mirror: true }, // jowls
      );
    if (sp.beard > 0) {
      const stub = mixHex(skin, sp.age > 50 ? '#8a8a8a' : '#20242a', 0.55);
      parts.push(
        { s: 'ell', at: [0, 0.78, 0.18], r: [0.22, 0.12, 0.2], color: stub, paint: sp.beard * 0.75, blend: 0.03 },
        { s: 'ell', at: [0, 0.865, 0.33], r: [0.07, 0.022, 0.03], color: stub, paint: sp.beard * 0.6, blend: 0.012 },
        { s: 'ell', at: [0, 0.84, 0.31], r: [0.078, 0.016, 0.05], color: lip, paint: 0.95, blend: 0.008 }, // the lips stay lips
        { s: 'ell', at: [0, 0.801, 0.31], r: [0.07, 0.022, 0.05], color: lip, paint: 0.95, blend: 0.008 },
      );
    }
    // hair: the shape (melted into the skull), its colour, and the brows
    const hs = sp.hair.style,
      L = sp.hair.length;
    const cap = hs !== 'bald';
    // (a paint is a little larger than its shape: a shape melted into the skull swells past its own outline)
    if (cap) parts.push({ s: 'ell', at: [0, 1.2, -0.07], r: [0.292 * sk, 0.3 * sk, 0.335 * sk], k: 0.03 }, { s: 'ell', at: [0, 1.21, -0.08], r: [0.31 * sk, 0.305 * sk, 0.35 * sk], color: hair, paint: hs === 'buzz' ? 0.6 : 0.97, blend: 0.012 });
    if (!opt.strands && (hs === 'long' || hs === 'bob')) {
      const low = hs === 'long' ? lerp(0.62, 0.42, clamp(L - 0.5)) : 0.74;
      parts.push(
        { s: 'cap', at: [0, 1.14, -0.13], to: [0, low, -0.19], r: [0.285 * sk, 0.2], color: hair, k: 0.05 },
        { s: 'cap', at: [0.2, 1.1, -0.03], to: [0.2, low + 0.08, -0.06], r: [0.075, 0.05], color: hair, k: 0.05, mirror: true },
        { s: 'cap', at: [0, 1.14, -0.13], to: [0, low, -0.19], r: [0.3 * sk, 0.22], color: hair, paint: 0.97, blend: 0.012 },
        { s: 'cap', at: [0.2, 1.1, -0.03], to: [0.2, low + 0.08, -0.06], r: [0.095, 0.07], color: hair, paint: 0.97, blend: 0.012, mirror: true },
      );
    }
    if (!opt.strands && hs === 'bun') parts.push({ s: 'sph', at: [0, 1.36, -0.27], r: 0.11, color: hair, k: 0.04 }, { s: 'sph', at: [0, 1.36, -0.27], r: 0.12, color: hair, paint: 0.96, blend: 0.012 });
    if (!opt.strands && hs === 'curly') parts.push({ s: 'ell', at: [0, 1.24, -0.06], r: [0.34, 0.33, 0.37], color: hair, k: 0.04 }, { s: 'ell', at: [0, 1.25, -0.06], r: [0.35, 0.34, 0.38], color: hair, paint: 0.96, blend: 0.012 });
    const brow = mixHex(hair, '#2a201a', 0.3);
    parts.push({ s: 'ell', at: [EYE.x, 1.13 + f * 0.006, 0.28], r: [0.075 - f * 0.008, 0.014 - f * 0.004, 0.03], color: brow, paint: 0.85, blend: 0.012, mirror: true, rot: [0, 0, -0.1 - f * 0.08] });
    const top = hs === 'curly' ? 1.6 : hs === 'bun' ? 1.5 : 1.52;
    return { parts, min: [-0.4, 0.38, -0.47], max: [0.4, top, 0.46] };
  }
  /** Where a groom grows on a head (face units) → 0…1: the scalp (and the long hair's shape), never the face. Pure. */
  function scalpMask(sp) {
    const hs = sp.hair.style,
      long = hs === 'long' || hs === 'bob';
    return (x, y, z) => {
      if (hs === 'bald') return 0;
      const dx = x / 0.3,
        dy = (y - 1.21) / 0.3,
        dz = (z + 0.08) / 0.345,
        d = Math.sqrt(dx * dx + dy * dy + dz * dz),
        onCap = clamp((1.06 - d) / 0.06) * clamp((y - 0.98) / 0.1 + (z < 0.1 ? 0.6 : 0)),
        // the long hair's own volume: behind the face plane and away from it
        onLong = long ? clamp((0.2 - z) / 0.08) * clamp((1.3 - y) / 0.05) * (Math.abs(x) > 0.18 || z < 0 ? 1 : 0) : 0,
        face = z > 0.16 && Math.abs(x) < 0.22 && y < 1.2 ? 0 : 1;
      return clamp(Math.max(onCap, onLong)) * face;
    };
  }

  // ── the body (metres; feet on y = 0, facing +z) ─────────────────────────
  /** The sculpture of a body for a spec: { parts, min, max, neck: [x, y, z] (where the head sits) }. Pure. */
  function bodyParts(sp) {
    const H = sp.H,
      hh = sp.hh,
      f = sp.sex,
      kid = sp.child,
      w = sp.width * (0.9 + sp.build * 0.3),
      wl = sp.width * (0.92 + sp.build * 0.2), // limbs
      skin = sp.skin,
      O = sp.outfit,
      P = kid ? { chest: 0.69, waist: 0.6, hip: 0.52, crotch: 0.45, knee: 0.27, elbow: 0.6, wrist: 0.47, tip: 0.385 } : { chest: 0.725, waist: 0.62, hip: 0.53, crotch: 0.47, knee: 0.285, elbow: 0.615, wrist: 0.485, tip: 0.38 },
      y = k => +(k * H).toFixed(4),
      shY = H - hh * (kid ? 1.3 : 1.42),
      st = sp.stoop * 0.05,
      sw = (0.19 - f * 0.02) * sp.width * (0.95 + sp.build * 0.12), // the shoulder joint's x
      ax = sw + 0.035 * wl + f * 0.005 + (O.dress ? 0.04 : 0), // the arm hangs a little away from the body
      top = O.top,
      bottom = O.dress ? skin : O.bottom,
      parts = [
        { s: 'ell', at: [0, y(P.chest), -st], r: [(0.165 - f * 0.012) * w, 0.17 * (H / 1.78), (0.112 + f * 0.005) * w], color: top }, // chest
        { s: 'ell', at: [0, y(P.waist), 0.005 - st * 0.5], r: [(0.142 - f * 0.02) * w, 0.12 * (H / 1.78), (0.1 + sp.build * 0.05) * w], color: top, k: 0.1 }, // abdomen
        { s: 'ell', at: [0, y(P.hip), -0.005], r: [(0.16 + f * 0.025) * w, 0.1 * (H / 1.78), 0.108 * w], color: bottom, k: 0.1 }, // pelvis
        { s: 'cap', at: [-sw + 0.02, shY - 0.025, -0.015 - st], to: [sw - 0.02, shY - 0.025, -0.015 - st], r: [0.058 * w, 0.058 * w], color: top, k: 0.08 }, // shoulders
        { s: 'sph', at: [sw - 0.005, shY - 0.045, -st], r: 0.052 * wl, color: top, k: 0.06, mirror: true }, // deltoids
        { s: 'cap', at: [0, shY - 0.04, -0.02 - st], to: [0, H - hh * 0.82, 0.005 - st * 2.2], r: [0.062 * sp.width, 0.052 * sp.width], color: skin, k: 0.05 }, // neck
        { s: 'ell', at: [0.07 * w, y(P.hip) - 0.05, -0.06], r: [0.08 * w, 0.09, 0.07], color: bottom, k: 0.08, mirror: true }, // seat
        // arms (limb 0): they melt into the shoulder, never into the side or a hand into a thigh
        { s: 'cap', at: [sw, shY - 0.045, -st], to: [ax, y(P.elbow), -0.025 - st * 0.5], r: [0.048 * wl, 0.038 * wl], color: top, k: 0.03, mirror: true, limb: 0 },
        { s: 'cap', at: [ax, y(P.elbow), -0.025 - st * 0.5], to: [ax + 0.012, y(P.wrist), 0.02], r: [0.038 * wl, 0.027 * wl], color: O.sleeves === 'short' ? skin : top, k: 0.03, mirror: true, limb: 0 },
        { s: 'ell', at: [ax + 0.014, y(P.wrist) - 0.035 * (H / 1.78), 0.028], r: [0.017 * wl, 0.048 * (H / 1.78), 0.04 * wl], color: skin, k: 0.02, mirror: true, limb: 0, rot: [0.1, 0, 0.05] }, // palm
        { s: 'cap', at: [ax + 0.014, y(P.wrist) - 0.06 * (H / 1.78), 0.03], to: [ax + 0.01, y(P.tip), 0.04], r: [0.016 * wl, 0.011 * wl], color: skin, k: 0.015, mirror: true, limb: 0 }, // fingers
        { s: 'cap', at: [ax + 0.004, y(P.wrist) - 0.02, 0.05], to: [ax - 0.006, y(P.wrist) - 0.06 * (H / 1.78), 0.07], r: [0.011 * wl, 0.009 * wl], color: skin, k: 0.012, mirror: true, limb: 0 }, // thumb
        // legs (limb 1): into the hips, not into each other
        { s: 'cap', at: [0.09 * w, y(P.crotch) + 0.04, 0], to: [0.095 * wl, y(P.knee), 0.012], r: [(0.085 + f * 0.006) * wl, 0.055 * wl], color: bottom, k: 0.06, mirror: true, limb: 1 },
        { s: 'cap', at: [0.095 * wl, y(P.knee), 0.012], to: [0.1 * wl, 0.075, -0.012], r: [0.052 * wl, 0.034 * wl], color: bottom, k: 0.03, mirror: true, limb: 1 },
        { s: 'ell', at: [0.1 * wl, y(P.knee) - 0.1 * (H / 1.78), -0.03], r: [0.047 * wl, 0.09 * (H / 1.78), 0.045 * wl], color: bottom, k: 0.05, mirror: true, limb: 1 }, // calf
        { s: 'ell', at: [0.105 * wl, 0.04, 0.045], r: [0.047 * wl, 0.042, 0.125 * (H / 1.78)], color: O.shoes, k: 0.03, mirror: true, limb: 1 }, // shoe
        { s: 'box', at: [0, -0.25, 0], r: [1, 0.25, 1], round: 0, cut: true, k: 0.01 }, // flat soles
      ];
    // the outfit: crisp edges between the top and the bottom (painted, not blended), a waistband, a collar, a dress
    parts.push(
      { s: 'ell', at: [0, y(P.chest), -st], r: [0.2 * w, 0.2 * (H / 1.78), 0.16 * w], color: top, paint: 0.97, blend: 0.01 },
      { s: 'ell', at: [0, y(P.waist), 0], r: [0.17 * w, 0.14 * (H / 1.78), 0.16 * w], color: top, paint: 0.97, blend: 0.01 },
    );
    if (!O.dress)
      parts.push(
        { s: 'ell', at: [0, y(P.hip), -0.01], r: [0.2 * w, 0.1 * (H / 1.78) + 0.02, 0.16 * w], color: bottom, paint: 0.97, blend: 0.01 },
        { s: 'cap', at: [0.09 * w, y(P.crotch) + 0.04, 0], to: [0.1 * wl, 0.08, 0], r: [0.1 * wl, 0.07 * wl], color: bottom, paint: 0.97, blend: 0.01, mirror: true },
      );
    if (!O.dress) parts.push({ s: 'cap', at: [-0.15 * w, y(P.waist) - 0.055, 0.003], to: [0.15 * w, y(P.waist) - 0.055, 0.003], r: [0.105 * w, 0.105 * w], color: mixHex(bottom, '#000000', 0.35), k: 0.04, paint: 0.5, blend: 0.012 });
    if (O.coat) parts.push({ s: 'cap', at: [0, y(P.chest) + 0.05, 0.02 - st], to: [0, y(P.hip) - 0.08, 0.02], r: [0.15 * w, 0.165 * w], color: top, k: 0.06 }); // the coat's skirt over the hips
    if (O.dress)
      parts.push(
        { s: 'cap', at: [0, y(P.waist), 0], to: [0, y(P.knee) + 0.06, 0.01], r: [0.165 * w, 0.19 * w], color: top, k: 0.04 },
        { s: 'cap', at: [0, y(P.waist), 0], to: [0, y(P.knee) + 0.06, 0.01], r: [0.175 * w, 0.2 * w], color: top, paint: 0.97, blend: 0.01 },
        { s: 'ell', at: [0, y(P.hip), 0], r: [0.2 * w, 0.12, 0.13 * w], color: top, paint: 0.97, blend: 0.01 },
      );
    parts.push({ s: 'ell', at: [0, shY - 0.01, 0.0 - st], r: [0.075 * sp.width, 0.022, 0.07 * sp.width], color: mixHex(top, '#ffffff', 0.1), k: 0.03 }); // collar
    return { parts, min: [-0.36 * sp.width - 0.06, -0.01, -0.22], max: [0.36 * sp.width + 0.06, H - hh * 0.7, 0.24], neck: [0, H - hh, 0.0 - st * 2.2], shY };
  }

  // ── the facial rig: pure weights ────────────────────────────────────────
  const RIG = ['jawOpen', 'mouthClose', 'mouthWide', 'mouthRound', 'mouthFV', 'mouthTeeth', 'smile', 'browUp', 'browDown', 'squint', 'blinkL', 'blinkR'];
  const MORPHS = RIG.slice(0, 10);
  /** A viseme of modules/kinetic.js ({ shape: closed | open | wide | round, open: 0…1 } or null) and a consonant (fv | teeth | null) → rig weights. */
  function visemeWeights(v, cons) {
    const out = {};
    if (!v) return out;
    const o = clamp(v.open || 0);
    if (v.shape === 'closed') out.mouthClose = 1;
    else if (v.shape === 'round') Object.assign(out, { mouthRound: 0.85, jawOpen: 0.1 + 0.3 * o });
    else if (v.shape === 'wide') Object.assign(out, { mouthWide: 0.75, jawOpen: 0.08 + 0.25 * o, mouthTeeth: 0.3 });
    else Object.assign(out, { jawOpen: 0.2 + 0.6 * o, mouthWide: 0.1 });
    if (cons === 'fv' && v.shape !== 'closed') return { mouthFV: 1, jawOpen: 0.05 };
    if (cons === 'teeth' && v.shape !== 'closed') return { mouthTeeth: 0.85, jawOpen: 0.06, mouthWide: 0.3 };
    return out;
  }
  const bare = w => String(w).toLowerCase().replace(/[^a-z]/g, '');
  /** The consonant being said at scene time t (the letters share the word's time, as kinetic.js reads them): fv | teeth | null. */
  function consonantAt(words, t) {
    for (const w of words || []) {
      if (t < w.t0 || t >= w.t1) continue;
      const l = bare(w.w || w.text || '') || 'a',
        c = l[Math.min(l.length - 1, Math.floor(((t - w.t0) / Math.max(1e-6, w.t1 - w.t0)) * l.length))];
      return 'fv'.includes(c) ? 'fv' : 'stdznjcxz'.includes(c) ? 'teeth' : null;
    }
    return null;
  }
  const hash = (a, b) => {
    let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x6b43a9b5, 0xc2b2ae35);
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
    h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
    return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
  };
  /** The lids' closure 0…1 at time t: a seeded blink every 2–5 s (one slot of 3.6 s holds one), now and then a double. Pure. */
  function blinkAt(t, seed) {
    const slot = 3.6,
      k0 = Math.floor(t / slot);
    let v = 0;
    for (let k = k0 - 1; k <= k0 + 1; k++) {
      const c = k * slot + 0.35 + hash(seed, k) * 2.6,
        centres = hash(seed + 7, k) < 0.18 ? [c, c + 0.34] : [c];
      for (const cc of centres) {
        const d = t - cc,
          b = d < 0 ? sm(-0.075, 0, d) : 1 - sm(0, 0.14, d);
        v = Math.max(v, b);
      }
    }
    return v;
  }
  /** The expression a pose of the acting rules gives (plus the head: tilt, nod). */
  const EXPR = {
    idle: {},
    think: { browDown: 0.35, mouthClose: 0.25, squint: 0.35, _tilt: 0.07, _nod: 0.04, _turn: -0.06 },
    wow: { browUp: 0.95, jawOpen: 0.2, _nod: -0.05 },
    wave: { smile: 0.85, browUp: 0.3, squint: 0.25, _tilt: -0.04 },
    cheer: { smile: 1, browUp: 0.5, jawOpen: 0.15 },
    point: { browUp: 0.35, smile: 0.3, _nod: 0.03 },
    count1: { smile: 0.25, browUp: 0.15, _nod: 0.02 },
    count2: { smile: 0.25, browUp: 0.2, _nod: -0.01 },
    count3: { smile: 0.3, browUp: 0.25, _nod: 0.02 },
  };
  /** The expression at t from a pose track [[t, pose], …] (or held weights), cross-faded over 0.3 s. Pure. */
  function expressionAt(track, t) {
    if (!Array.isArray(track) || !track.length) return {};
    let i = -1;
    for (let n = 0; n < track.length; n++) if (track[n][0] <= t) i = n;
    if (i < 0) return Object.assign({}, EXPR[track[0][1]] || {});
    const cur = EXPR[track[i][1]] || {},
      prev = i > 0 ? EXPR[track[i - 1][1]] || {} : cur,
      k = sm(0, 0.3, t - track[i][0]),
      out = {};
    for (const key of new Set([...Object.keys(cur), ...Object.keys(prev)])) out[key] = lerp(prev[key] || 0, cur[key] || 0, k);
    return out;
  }
  /** Held face keys [[t, { … }], …] (or one { … }) at t, linear between keys. */
  function faceKeys(face, t) {
    if (!face) return {};
    if (!Array.isArray(face)) return Object.assign({}, face);
    let a = face[0],
      b = face[face.length - 1];
    for (let n = 0; n < face.length; n++) if (face[n][0] <= t) (a = face[n]), (b = face[n + 1] || face[n]);
    const k = b === a ? 1 : clamp((t - a[0]) / Math.max(1e-6, b[0] - a[0])),
      out = {};
    for (const key of new Set([...Object.keys(a[1]), ...Object.keys(b[1])])) out[key] = lerp(a[1][key] || 0, b[1][key] || 0, t < a[0] ? 0 : k);
    return out;
  }
  /**
   * Every rig weight at scene time t. rig: { mouth(t) → viseme | null, words, poses (a pose track), face (held keys),
   * seed, blink (false: none) }. The mouth's shapes are smoothed over ±50 ms; the mouth channels of the voice win over the
   * expression's, the rest add. Returns { weights, head: { tilt, nod, turn }, talking }. Pure.
   */
  function faceAt(rig, t) {
    const w = {};
    const add = (src, k = 1) => {
      for (const key in src) if (key[0] !== '_') w[key] = (w[key] || 0) + src[key] * k;
    };
    const expr = expressionAt(rig.poses, t);
    add(faceKeys(rig.face, t));
    add(expr);
    let talking = 0;
    if (rig.mouth) {
      const taps = [-0.05, -0.025, 0, 0.025, 0.05],
        tw = [1, 2, 3, 2, 1],
        lips = {};
      let heard = 0;
      taps.forEach((d, n) => {
        const v = rig.mouth(t + d);
        if (v) heard += tw[n];
        const ww = visemeWeights(v, v ? consonantAt(rig.words, t + d) : null);
        for (const key in ww) lips[key] = (lips[key] || 0) + (ww[key] * tw[n]) / 9;
      });
      talking = heard / 9;
      if (talking > 0) for (const key of ['jawOpen', 'mouthClose', 'mouthWide', 'mouthRound', 'mouthFV', 'mouthTeeth']) w[key] = lerp(w[key] || 0, lips[key] || 0, talking);
    }
    if (rig.blink !== false) {
      const b = blinkAt(t, rig.seed || 1) * (1 - clamp((w.browUp || 0) - 0.6) * 2); // wide eyes in surprise do not blink
      w.blinkL = Math.max(w.blinkL || 0, b);
      w.blinkR = Math.max(w.blinkR || 0, b);
    }
    for (const key in w) w[key] = clamp(w[key]);
    return { weights: w, head: { tilt: expr._tilt || 0, nod: expr._nod || 0, turn: expr._turn || 0 }, talking };
  }

  // ── blendshapes as deformation fields over the head (face units) ────────
  const g2 = (d, r) => Math.exp(-(d * d) / (r * r));
  /** The displacement of channel `name` at a head vertex (face units) → [dx, dy, dz] at weight 1. Pure. */
  function morphAt(name, x, y, z) {
    const ax = Math.abs(x),
      sx = x < 0 ? -1 : 1,
      front = sm(0.16, 0.26, z),
      dyM = y - MOUTH.y,
      lips = sm(MOUTH.w + 0.03, MOUTH.w - 0.01, ax) * g2(dyM, 0.045) * front;
    switch (name) {
      case 'jawOpen': {
        const ytop = 0.836 + 0.1 * sm(MOUTH.w - 0.005, 0.2, ax),
          k = sm(ytop, 0.812, y) * sm(0.56, 0.68, y) * sm(-0.14, 0.04, z),
          a = 0.3,
          py = y - JAW[1],
          pz = z - JAW[2],
          ry = py * Math.cos(a) - pz * Math.sin(a),
          rz = py * Math.sin(a) + pz * Math.cos(a);
        return [0, (ry - py) * k, (rz - pz) * k * 0.7];
      }
      case 'mouthClose':
        return [0, -dyM * 0.5 * lips * (Math.abs(dyM) < 0.04 ? 1 : 0), 0.004 * lips];
      case 'mouthWide': {
        const c = sm(0.0, 0.08, ax) * sm(0.17, 0.09, ax) * g2(dyM, 0.04) * front;
        return [sx * 0.018 * c, -dyM * 0.25 * lips, -0.012 * c];
      }
      case 'mouthRound':
        return [-x * 0.32 * lips, dyM * 0.3 * lips, 0.02 * lips];
      case 'mouthFV': {
        const k = sm(MOUTH.y, MOUTH.y - 0.02, y) * sm(0.765, 0.79, y) * sm(MOUTH.w + 0.02, MOUTH.w - 0.02, ax) * front;
        return [0, 0.013 * k, -0.014 * k];
      }
      case 'mouthTeeth':
        return [0, (dyM > 0 ? 0.007 : -0.004) * lips, 0];
      case 'smile': {
        const c = g2(ax - 0.075, 0.035) * g2(dyM, 0.035) * front,
          ch = g2(Math.hypot(ax - 0.15, y - 0.93, (z - 0.22) * 0.8), 0.07);
        return [sx * 0.012 * c + sx * 0.004 * ch, 0.016 * c + 0.009 * ch, -0.008 * c + 0.006 * ch];
      }
      case 'browUp': {
        const k = g2(ax - 0.1, 0.08) * g2(y - 1.13, 0.05) * sm(0.18, 0.26, z);
        return [0, 0.014 * k, 0.002 * k];
      }
      case 'browDown': {
        const k = g2(ax - 0.06, 0.06) * g2(y - 1.12, 0.045) * sm(0.18, 0.26, z);
        return [-sx * 0.006 * k, -0.012 * k, 0.003 * k];
      }
      case 'squint': {
        const k = g2(Math.hypot(ax - EYE.x, (y - (EYE.y - 0.045)) * 1.4), 0.035) * sm(0.2, 0.27, z);
        return [0, 0.007 * k, 0.003 * k];
      }
    }
    return [0, 0, 0];
  }
  /** The morph targets of a head's positions (Float32Array, face units) → { name: Float32Array of deltas }. Pure. */
  function morphTargets(position) {
    const n = position.length / 3,
      out = {};
    for (const name of MORPHS) {
      const d = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        const m = morphAt(name, position[i * 3], position[i * 3 + 1], position[i * 3 + 2]);
        d[i * 3] = m[0];
        d[i * 3 + 1] = m[1];
        d[i * 3 + 2] = m[2];
      }
      out[name] = d;
    }
    return out;
  }

  // ── animals (metres, facing +z) ─────────────────────────────────────────
  const COATS = {
    dog: { golden: '#c4934f', black: '#1b1918', chocolate: '#583824', white: '#e9e2d4', grey: '#8a8580' },
    cat: { tabby: '#9a7a58', ginger: '#c9773a', black: '#1a1817', grey: '#7d7b7a', white: '#ece7de' },
    horse: { bay: '#6a3a1e', chestnut: '#8a4a24', black: '#1a1716', grey: '#a19d98', white: '#e7e2d8' },
  };
  /** The body, head and tail of an animal: { body, head, tail, pivots, eyes, height, … }. Pure. */
  function animalParts(kind, o = {}) {
    const C = COATS[kind],
      coat = colour(o.color, C, Object.keys(C)[0]),
      dark = mixHex(coat, '#000000', 0.6),
      pale = mixHex(coat, '#ffffff', 0.35),
      tipC = '#fff6ea'; // the fur shader multiplies the coat by the tip: near white, a little lighter at the ends
    if (kind === 'dog')
      return {
        coat,
        body: { res: 104, min: [-0.26, -0.01, -0.56], max: [0.26, 0.7, 0.52], parts: [
          { s: 'ell', at: [0, 0.45, 0.2], r: [0.14, 0.16, 0.19], color: coat },
          { s: 'ell', at: [0, 0.46, -0.04], r: [0.13, 0.13, 0.3], color: coat, k: 0.1 },
          { s: 'ell', at: [0, 0.47, -0.3], r: [0.125, 0.135, 0.15], color: coat, k: 0.1 },
          { s: 'cap', at: [0, 0.5, 0.28], to: [0, 0.62, 0.4], r: [0.1, 0.075], color: coat, k: 0.08 },
          { s: 'ell', at: [0, 0.36, 0.25], r: [0.1, 0.1, 0.12], color: pale, paint: 0.4, blend: 0.05 },
          { s: 'cap', at: [0.075, 0.38, 0.25], to: [0.075, 0.05, 0.27], r: [0.048, 0.03], color: coat, k: 0.05, mirror: true, limb: 0 },
          { s: 'ell', at: [0.075, 0.026, 0.3], r: [0.038, 0.026, 0.055], color: coat, k: 0.02, mirror: true, limb: 0 },
          { s: 'cap', at: [0.08, 0.46, -0.3], to: [0.085, 0.26, -0.37], r: [0.07, 0.045], color: coat, k: 0.06, mirror: true, limb: 1 },
          { s: 'cap', at: [0.085, 0.26, -0.37], to: [0.08, 0.05, -0.31], r: [0.035, 0.028], color: coat, k: 0.03, mirror: true, limb: 1 },
          { s: 'ell', at: [0.08, 0.026, -0.28], r: [0.037, 0.026, 0.052], color: coat, k: 0.02, mirror: true, limb: 1 },
          { s: 'box', at: [0, -0.25, 0], r: [1, 0.25, 1], round: 0, cut: true, k: 0.01 },
        ] },
        headPivot: [0, 0.62, 0.4],
        head: { res: 96, min: [-0.13, 0.55, 0.32], max: [0.13, 0.82, 0.72], parts: [
          { s: 'ell', at: [0, 0.705, 0.47], r: [0.085, 0.078, 0.095], color: coat },
          { s: 'cap', at: [0, 0.67, 0.52], to: [0, 0.65, 0.645], r: [0.054, 0.04], color: coat, k: 0.04 },
          { s: 'ell', at: [0.035, 0.645, 0.6], r: [0.03, 0.025, 0.05], color: coat, k: 0.03, mirror: true }, // flews
          { s: 'sph', at: [0, 0.672, 0.688], r: 0.026, color: '#141112', k: 0.012, blend: 0.006 },
          { s: 'sph', at: [0, 0.672, 0.688], r: 0.03, color: '#141112', paint: 0.95, blend: 0.006 }, // the nose leather
          { s: 'ell', at: [0.082, 0.665, 0.45], r: [0.018, 0.068, 0.045], color: mixHex(coat, '#000000', 0.15), k: 0.025, mirror: true, rot: [0, 0, 0.22] }, // ears
          { s: 'ell', at: [0.044, 0.716, 0.548], r: [0.022, 0.018, 0.02], cut: true, k: 0.015, mirror: true },
          { s: 'cap', at: [0, 0.632, 0.56], to: [0, 0.64, 0.66], r: [0.03, 0.02], color: '#2a1a18', paint: 0.6, blend: 0.01 }, // the lip line
        ] },
        eyes: { at: [0.044, 0.717, 0.546], r: 0.0165, iris: 0.8, color: colour(o.eyes, EYES, '#4a2a14'), pupil: 0.5 },
        tailPivot: [0, 0.52, -0.42],
        tail: { res: 56, min: [-0.06, 0.25, -0.75], max: [0.06, 0.58, -0.38], parts: [{ s: 'cap', at: [0, 0.52, -0.42], to: [0, 0.36, -0.66], r: [0.03, 0.012], color: coat }] },
        fur: { length: 0.02, droop: 0.6, freq: 40, lean: 0.25, thin: 0.6, tip: tipC },
        height: 0.75, wide: 1.4, turn: 30, focus: [0, 0.7, 0.55],
      };
    if (kind === 'cat')
      return {
        coat,
        stripes: o.color == null || o.color === 'tabby',
        body: { res: 96, min: [-0.16, -0.01, -0.23], max: [0.16, 0.34, 0.2], parts: [
          { s: 'ell', at: [0, 0.13, -0.05], r: [0.105, 0.125, 0.135], color: coat },
          { s: 'ell', at: [0, 0.2, 0.04], r: [0.08, 0.115, 0.08], color: coat, k: 0.07 },
          { s: 'ell', at: [0.072, 0.075, -0.04], r: [0.048, 0.075, 0.1], color: coat, k: 0.04, mirror: true },
          { s: 'cap', at: [0, 0.24, 0.04], to: [0, 0.29, 0.07], r: [0.055, 0.048], color: coat, k: 0.05 },
          { s: 'ell', at: [0, 0.18, 0.09], r: [0.06, 0.08, 0.04], color: pale, paint: 0.6, blend: 0.03 },
          { s: 'cap', at: [0.038, 0.17, 0.085], to: [0.038, 0.02, 0.1], r: [0.022, 0.016], color: coat, k: 0.03, mirror: true, limb: 0 },
          { s: 'ell', at: [0.038, 0.012, 0.115], r: [0.02, 0.013, 0.028], color: pale, k: 0.015, mirror: true, limb: 0 },
          { s: 'cap', at: [0.1, 0.03, -0.12], to: [0.13, 0.02, 0.02], r: [0.018, 0.016], color: coat, k: 0.02, limb: 1 }, // the tail around the paws
          { s: 'cap', at: [0.13, 0.02, 0.02], to: [0.07, 0.015, 0.13], r: [0.016, 0.012], color: dark, k: 0.02, limb: 1 },
          { s: 'box', at: [0, -0.25, 0], r: [1, 0.25, 1], round: 0, cut: true, k: 0.01 },
        ] },
        headPivot: [0, 0.29, 0.07],
        head: { res: 96, min: [-0.1, 0.25, 0.0], max: [0.1, 0.45, 0.19], parts: [
          { s: 'ell', at: [0, 0.33, 0.085], r: [0.063, 0.056, 0.058], color: coat },
          { s: 'ell', at: [0.03, 0.312, 0.118], r: [0.034, 0.028, 0.03], color: coat, k: 0.03, mirror: true },
          { s: 'ell', at: [0, 0.31, 0.142], r: [0.024, 0.017, 0.018], color: pale, k: 0.02 },
          { s: 'ell', at: [0, 0.322, 0.158], r: [0.009, 0.006, 0.006], color: '#c98a86', k: 0.006 },
          { s: 'cap', at: [0.038, 0.37, 0.08], to: [0.05, 0.425, 0.074], r: [0.026, 0.004], color: coat, k: 0.02, mirror: true },
          { s: 'ell', at: [0.04, 0.39, 0.09], r: [0.012, 0.02, 0.004], color: '#d8a49c', paint: 0.5, blend: 0.006, mirror: true },
          { s: 'ell', at: [0.027, 0.338, 0.128], r: [0.016, 0.012, 0.014], cut: true, k: 0.01, mirror: true },
          { s: 'ell', at: [0, 0.3, 0.13], r: [0.03, 0.02, 0.03], color: pale, paint: 0.6, blend: 0.02 },
        ] },
        eyes: { at: [0.027, 0.339, 0.127], r: 0.0135, iris: 0.92, color: colour(o.eyes, { green: '#7a9a3a', amber: '#c89a2a', blue: '#6a9ac8' }, '#a8a032'), pupil: 0.45, slit: 0.28 },
        fur: { length: 0.012, droop: 0.4, freq: 60, lean: 0.2, thin: 0.6, tip: tipC },
        height: 0.43, wide: 0.8, turn: 15, focus: [0, 0.33, 0.12],
      };
    // horse
    return {
      coat,
      body: { res: 120, min: [-0.42, -0.01, -1.2], max: [0.42, 1.95, 1.15], parts: [
        { s: 'ell', at: [0, 1.2, 0], r: [0.29, 0.32, 0.68], color: coat },
        { s: 'ell', at: [0, 1.22, 0.58], r: [0.26, 0.32, 0.27], color: coat, k: 0.12 },
        { s: 'ell', at: [0, 1.28, -0.6], r: [0.28, 0.3, 0.3], color: coat, k: 0.12 },
        { s: 'cap', at: [0, 1.32, 0.68], to: [0, 1.74, 0.98], r: [0.21, 0.12], color: coat, k: 0.1 },
        { s: 'cap', at: [0, 1.62, 0.78], to: [0, 1.82, 0.95], r: [0.05, 0.04], color: dark, k: 0.04 }, // the mane's ridge
        { s: 'cap', at: [0.14, 1.0, 0.6], to: [0.14, 0.5, 0.63], r: [0.085, 0.055], color: coat, k: 0.06, mirror: true, limb: 0 },
        { s: 'cap', at: [0.14, 0.5, 0.63], to: [0.14, 0.07, 0.65], r: [0.042, 0.037], color: dark, k: 0.03, mirror: true, limb: 0 },
        { s: 'cap', at: [0.14, 0.07, 0.65], to: [0.14, 0.0, 0.68], r: [0.058, 0.064], color: '#1a1512', k: 0.02, mirror: true, limb: 0 },
        { s: 'cap', at: [0.15, 1.15, -0.64], to: [0.15, 0.6, -0.78], r: [0.12, 0.058], color: coat, k: 0.07, mirror: true, limb: 1 },
        { s: 'cap', at: [0.15, 0.6, -0.78], to: [0.15, 0.07, -0.7], r: [0.045, 0.037], color: dark, k: 0.03, mirror: true, limb: 1 },
        { s: 'cap', at: [0.15, 0.07, -0.7], to: [0.15, 0.0, -0.67], r: [0.058, 0.064], color: '#1a1512', k: 0.02, mirror: true, limb: 1 },
        { s: 'box', at: [0, -0.25, 0], r: [1, 0.25, 1], round: 0, cut: true, k: 0.01 },
      ] },
      headPivot: [0, 1.76, 0.97],
      head: { res: 104, min: [-0.18, 1.35, 0.82], max: [0.18, 2.1, 1.55], parts: [
        { s: 'ell', at: [0, 1.79, 1.04], r: [0.11, 0.13, 0.13], color: coat },
        { s: 'cap', at: [0, 1.82, 1.06], to: [0, 1.53, 1.38], r: [0.1, 0.07], color: coat, k: 0.08 },
        { s: 'ell', at: [0, 1.5, 1.41], r: [0.072, 0.068, 0.085], color: mixHex(coat, '#000000', 0.25), k: 0.05 },
        { s: 'ell', at: [0.04, 1.5, 1.47], r: [0.014, 0.022, 0.018], cut: true, k: 0.012, mirror: true },
        { s: 'ell', at: [0.08, 1.73, 1.02], r: [0.04, 0.1, 0.08], color: coat, k: 0.06, mirror: true }, // the cheek
        { s: 'cap', at: [0.065, 1.92, 0.99], to: [0.075, 2.05, 0.97], r: [0.032, 0.008], color: coat, k: 0.02, mirror: true },
        { s: 'ell', at: [0, 1.82, 1.15], r: [0.03, 0.05, 0.02], color: '#efe9e0', paint: o.color === 'white' ? 0 : 0.8, blend: 0.02 }, // a star
      ] },
      eyes: { at: [0.098, 1.8, 1.1], r: 0.026, iris: 0.86, color: colour(o.eyes, EYES, '#2a1a10'), pupil: 0.55, turn: 0.9 },
      tailPivot: [0, 1.38, -0.88],
      tail: { res: 56, min: [-0.1, 0.65, -1.15], max: [0.1, 1.45, -0.82], parts: [{ s: 'cap', at: [0, 1.38, -0.88], to: [0, 0.75, -1.02], r: [0.055, 0.03], color: dark }] },
      fur: { length: 0.006, droop: 0.3, freq: 60, lean: 0.4, thin: 0.5, tip: tipC },
      mane: dark,
      height: 2.05, wide: 1.6, turn: 62, focus: [0, 1.7, 1.15],
    };
  }

  // ── hair & skin: the other library's API, or these stubs ────────────────
  const STUB_HAIR = {
    stub: true,
    /** groom(mesh, spec) → the strands to add beside the mesh (fur shells here). spec: { color, tip, length, curl, droop, density, mask(x, y, z), key, geometry } */
    groom(mesh, s = {}) {
      if (!REAL.fur) return null;
      return REAL.fur(mesh, { key: s.key, geometry: s.geometry, length: s.length || 0.03, droop: s.droop == null ? 0.8 : s.droop, wind: s.wind == null ? 0.02 : s.wind, freq: s.curl ? 14 : s.freq || 8.5, lean: s.curl ? 0.5 : s.lean == null ? 0.08 : s.lean, thin: s.density == null ? 0.56 : 1 - s.density * 0.5, gloss: s.gloss == null ? 1.2 : s.gloss, tip: s.tip || s.color || '#3a2c22', lenAt: s.mask });
    },
  };
  const STUB_SKIN = {
    stub: true,
    /** material(opts) → a skin material. opts: { tone, vertexColors, map, normalMap, roughness, sss, bump, name } */
    material(o = {}) {
      if (!REAL.mat) return null;
      const over = { color: o.vertexColors ? '#ffffff' : o.tone || '#c69a7d', sss: o.sss == null ? 0.32 : o.sss, bump: o.bump == null ? 0.0012 : o.bump };
      if (o.vertexColors) over.vertexColors = true;
      if (o.roughness != null) over.roughness = o.roughness;
      return REAL.mat('skin', over);
    },
  };
  const hairAPI = () => (REAL.hair && typeof REAL.hair.groom === 'function' ? REAL.hair : STUB_HAIR);
  const skinAPI = () => (REAL.skin && typeof REAL.skin.material === 'function' ? REAL.skin : STUB_SKIN);
  /**
   * The hair & skin library (styles/_hair.js, styles/_skin.js) when it is bundled: strands and cards through the build
   * ctx's hair(mesh, spec), the skin model through mat('skin', Reel.real.skin.params(…)). `shells: true` on the subject's
   * options keeps the old fur shells and the plain skin (a cheaper fallback).
   */
  const strandsOn = ctx => !!(ctx.hair && REAL.hair && typeof REAL.hair.mesh === 'function' && !(ctx.o && ctx.o.shells));
  const skinOf = (ctx, o) =>
    strandsOn(ctx) && REAL.skin && typeof REAL.skin.params === 'function'
      ? ctx.mat('skin', Object.assign(REAL.skin.params({ tone: o.tone, age: o.age, oil: o.oil, freckles: o.freckles, vertexColors: !!o.vertexColors }), o.vertexColors ? { vertexColors: true } : {}))
      : skinAPI().material(o);
  // the cast's hair styles → the groom styles
  const GROOM = { short: 'short', long: 'long', bob: 'bob', bun: 'bun', curly: 'curly', buzz: 'crop', bald: 'bald' };

  // ── building (THREE from here on) ───────────────────────────────────────
  const geo = new Map();
  /** A BufferGeometry of a sculpture, built once per key (with the head's morph targets when asked). */
  function geometry(T3, key, def, morphs) {
    if (geo.has(key)) return geo.get(key);
    const s = REAL.sculpt(Object.assign({ band: true }, def)), // narrow band: a fine head in a second or two
      g = new T3.BufferGeometry();
    g.setAttribute('position', new T3.BufferAttribute(s.position, 3));
    g.setAttribute('normal', new T3.BufferAttribute(s.normal, 3));
    g.setAttribute('color', new T3.BufferAttribute(s.color, 3));
    if (s.curv) g.setAttribute('curv', new T3.BufferAttribute(s.curv, 1)); // the skin model's scatter (styles/_skin.js)
    g.setIndex(new T3.BufferAttribute(s.index, 1));
    if (morphs) {
      const mt = morphTargets(s.position);
      g.morphAttributes.position = MORPHS.map(n => {
        const a = new T3.BufferAttribute(mt[n], 3);
        a.name = n;
        return a;
      });
      g.morphTargetsRelative = true;
    }
    g.computeBoundingSphere();
    geo.set(key, g);
    return g;
  }
  const meshOf = (T3, g, material) => {
    const m = new T3.Mesh(g, material);
    m.castShadow = m.receiveShadow = true;
    return m;
  };
  const tier = () => (REAL.gl && REAL.gl() ? REAL.gl().tier : 'draft');
  const headRes = () => ({ preview: 128, draft: 150, full: 176, ultra: 196 })[tier()] || 150;

  /** A human: { root, update, head } — see the header. */
  function buildHuman(kind, ctx) {
    const { T3, mat, o, rng, S } = ctx,
      sp = humanSpec(kind, o),
      strands = strandsOn(ctx),
      key = JSON.stringify(sp) + (strands ? ':strands' : ''),
      skinMat = skinOf(ctx, { tone: sp.skin, age: sp.age, oil: o.oil, freckles: o.freckles, vertexColors: true, sss: 0.32, bump: 0.0012, name: 'skin' }),
      body = meshOf(T3, geometry(T3, 'body' + key, Object.assign({ res: { preview: 112, draft: 128, full: 150, ultra: 170 }[tier()] || 128 }, bodyParts(sp))), skinMat),
      bp = bodyParts(sp),
      hp = headParts(sp, { strands }),
      res = headRes(),
      headGeo = geometry(T3, 'head' + res + key, { res, min: hp.min, max: hp.max, parts: hp.parts }, true),
      head = meshOf(T3, headGeo, skinMat),
      s = sp.hh / 0.795, // face units → metres
      root = new T3.Group(),
      pivot = new T3.Group(), // the neck: the head turns about it
      hg = new T3.Group(); // the head in face units
    head.morphTargetInfluences = new Array(MORPHS.length).fill(0);
    head.morphTargetDictionary = Object.fromEntries(MORPHS.map((n, i) => [n, i]));
    pivot.position.set(0, bp.shY + 0.035, bp.neck[2]);
    hg.scale.setScalar(s);
    hg.position.set(0, sp.H - sp.hh - 0.655 * s - pivot.position.y, 0.05 * s);
    hg.add(head);
    pivot.add(hg);
    root.add(body, pivot);
    // hair
    if (strands) {
      // strands from the painted scalp, resting on the skull, the face and the shoulders (as the `face` subject's)
      const sk = sp.child ? 1.07 : 1, scalp = (x, y, z) => { const dx = x / (0.3 * sk), dy = (y - 1.21) / (0.3 * sk), dz = (z + 0.08) / (0.345 * sk), d = Math.sqrt(dx * dx + dy * dy + dz * dz); return clamp((1.04 - d) / 0.06) * clamp((y - 0.98) / 0.1 + (z < 0.1 ? 0.6 : 0)); }; // prettier-ignore
      const collide = [{ at: [0, 1.2, -0.07], r: [0.3 * sk, 0.31 * sk, 0.345 * sk] }, { at: [0, 0.97, 0.06], r: [0.25, 0.28, 0.26] }, { at: [0, 0.98, 0.14], r: [0.21, 0.24, 0.28] }, { at: [0, 0.79, 0.08], r: [0.2, 0.14, 0.19] }, { at: [0, 0.2, -0.05], r: [0.6, 0.21, 0.26] }, { at: [0, 0.55, -0.05], r: [0.15, 0.3, 0.16] }]; // prettier-ignore
      const gs = GROOM[sp.hair.style] || 'short';
      if (gs !== 'bald') {
        const base = REAL.hair.spec({ style: gs });
        hg.add(ctx.hair(head, { style: gs, color: sp.hair.color, length: base.length * sp.hair.length, curl: sp.hair.curl ? Math.max(base.curl, sp.hair.curl) : base.curl, seed: 7, region: scalp, collide, center: [0, 1.14, -0.03], bunAt: [0, 1.36, -0.25] }));
      }
      const browCol = mixHex(sp.hair.color, '#2a201a', 0.3);
      hg.add(ctx.hair(head, { style: 'brow', color: browCol, seed: 21, swing: 0, comb: p => [Math.sign(p[0]), 0.3, 0], lift: 0.08, children: 6, region: (x, y, z) => { const dx = (Math.abs(x) - EYE.x) / 0.07, dy = (y - 1.128 + (Math.abs(x) - EYE.x) * 0.1) / 0.016; return z > 0.2 && dx * dx + dy * dy < 1 ? 1 : 0; } })); // prettier-ignore
      if (sp.beard > 0.3) hg.add(ctx.hair(head, { style: 'stubble', color: browCol, seed: 23, swing: 0, region: (x, y, z) => (z > 0.02 && y < 0.95 && y > 0.66 && !(y > 0.78 && y < 0.86 && Math.abs(x) < 0.09 && z > 0.25) ? clamp((0.95 - y) / 0.05) : 0) }));
    } else if (sp.hair.style !== 'bald') {
      const groomGeo = REAL.coarse ? REAL.coarse(T3, 'hairbase' + key, { band: true, min: hp.min, max: hp.max, parts: hp.parts }, 96) : null,
        long = sp.hair.style === 'long' || sp.hair.style === 'bob',
        strands = hairAPI().groom(head, {
          key: 'hair' + sp.hair.style,
          geometry: groomGeo,
          color: sp.hair.color,
          tip: '#a8988c', // a multiplier of the hair's colour toward the ends (realistic.js's fur shader)
          length: (sp.hair.style === 'buzz' ? 0.008 : long ? 0.03 : sp.hair.style === 'curly' ? 0.04 : 0.022) * sp.hair.length,
          curl: sp.hair.curl,
          gloss: 0.4,
          droop: long ? 1 : 0.85,
          mask: scalpMask(sp),
        });
      if (strands) hg.add(strands);
    }
    // eyes, lids and lashes, teeth
    const seed = Math.floor(rng() * 1e5),
      eyes = [],
      lids = [],
      eyeR = EYE.r * (sp.child ? 1.06 : 1),
      lidMat = skinOf(ctx, { tone: sp.skin, age: sp.age, oil: o.oil, sss: 0.3, bump: 0.0012, name: 'lid' });
    for (const sx of [1, -1]) {
      const e = REAL.eyeball(T3, mat, eyeR, sp.eyes, seed, { glint: 0.07 });
      e.position.set(EYE.x * sx, EYE.y, EYE.z);
      eyes.push(e);
      hg.add(e);
      const lid = (a0, a1) => {
        const l = new T3.Mesh(new T3.SphereGeometry(eyeR * 1.105, 40, 16, 0, PI * 2, a0, a1), lidMat);
        l.rotation.x = -0.1;
        l.position.copy(e.position);
        l.castShadow = false;
        hg.add(l);
        return l;
      };
      const up = lid(0, 1.42),
        lo = lid(1.98, 1.2);
      if (strands) {
        // lashes: a small groom on each lid's edge — the upper one moves with the blink
        const lr = eyeR * 1.106,
          edge = (th, n, down) => Array.from({ length: n }, (_, i) => {
            const ph = (i / (n - 1) - 0.5) * 2.3, out = [Math.sin(ph), down, Math.cos(ph)]; // prettier-ignore
            return { p: [lr * Math.sin(th) * Math.sin(ph), lr * Math.cos(th), lr * Math.sin(th) * Math.cos(ph)], n: out, dir: out };
          }),
          lashCol = mixHex(sp.hair.color, '#000000', 0.6);
        up.add(ctx.hair(null, { style: 'lash', roots: edge(1.42, 46, -0.25), length: 0.021, color: lashCol, swing: 0, seed: 3 + sx }));
        lo.add(ctx.hair(null, { style: 'lash', roots: edge(1.98, 26, -0.6), length: 0.011, upcurl: -0.4, color: lashCol, swing: 0, seed: 5 + sx }));
        lids.push({ up, lo });
        continue;
      }
      const lash = new T3.Mesh(new T3.TorusGeometry(eyeR * 1.1 * Math.sin(1.42), eyeR * 0.075, 6, 28, PI), new T3.MeshStandardMaterial({ color: mixHex(sp.hair.color, '#000000', 0.6), roughness: 0.7 }));
      lash.rotation.x = PI / 2;
      lash.position.y = eyeR * 1.1 * Math.cos(1.42);
      lash.scale.set(1, 1, 1);
      up.add(lash);
      lids.push({ up, lo });
    }
    const enamel = REAL.mat('plastic', { color: '#e9e3d6', roughness: 0.3 }),
      teeth = (y, r, tube, arc) => {
        // a torus arc in the XY plane, turned flat (local z → down) with the middle of the arc toward +z
        const m = new T3.Mesh(new T3.TorusGeometry(r, tube, 8, 24, arc), enamel);
        m.rotation.set(PI / 2, 0, PI / 2 - arc / 2);
        m.scale.set(1, 1, 1.6);
        m.position.set(0, y, MOUTH.z - 0.03 - r);
        m.castShadow = false;
        return m;
      },
      upperT = teeth(MOUTH.y + 0.016, 0.052, 0.0075, PI * 0.62),
      jaw = new T3.Group(),
      lowerT = teeth(MOUTH.y - 0.017, 0.048, 0.007, PI * 0.58);
    jaw.position.set(JAW[0], JAW[1], JAW[2]);
    lowerT.position.y -= JAW[1];
    lowerT.position.z -= JAW[2];
    jaw.add(lowerT);
    hg.add(upperT, jaw);
    // the drivers
    const lips = !!o.lips && R.kinetic && S && S.words ? R.kinetic.mouthOf(S) : null,
      poses = o.act === 'auto' && R.kinetic && S && S.words ? R.kinetic.act(S.words, Object.keys(EXPR)) : null,
      rig = { mouth: lips, words: S && S.words, poses, face: o.face, seed: seed + 3, blink: o.blink !== false },
      gaze = o.gaze || 'camera',
      breathe = 3.9 + (seed % 7) * 0.1;
    root.userData.rig = rig;
    return {
      root,
      head: { node: hg, at: [0, 1.0, 0.1], span: 0.795 }, // in hg's units: where the face is, and the head's height
      update(t, env) {
        const F = faceAt(rig, t),
          W = F.weights,
          inf = head.morphTargetInfluences;
        MORPHS.forEach((n, i) => (inf[i] = W[n] || 0));
        lids.forEach((l, i) => {
          const b = i === 0 ? W.blinkL || 0 : W.blinkR || 0,
            sq = W.squint || 0;
          l.up.rotation.x = -0.2 + b * 0.88 - (W.browUp || 0) * 0.12 + sq * 0.12;
          l.lo.rotation.x = -0.1 - sq * 0.16 - b * 0.05;
        });
        jaw.rotation.x = 0.3 * (W.jawOpen || 0);
        upperT.visible = lowerT.visible = (W.jawOpen || 0) + (W.mouthTeeth || 0) + (W.mouthWide || 0) > 0.02;
        // idle: breathing, weight from foot to foot, the head's small life (larger while talking), the expression's tilt
        const br = Math.sin((t / breathe) * PI * 2);
        body.scale.set(1 + br * 0.004, 1 + br * 0.002, 1 + br * 0.007);
        root.rotation.z = Math.sin(t * 0.37 + seed) * 0.008;
        root.position.x = Math.sin(t * 0.37 + seed) * 0.012;
        const nz = R.noise,
          live = 1 + F.talking * 1.6,
          wob = (k, sp2) => (nz ? (nz.n1(t * sp2, seed + k) - 0.5) * 2 : Math.sin(t * sp2 + k));
        pivot.rotation.set(F.head.nod + wob(1, 0.35) * 0.025 * live + (W.jawOpen || 0) * 0.03, F.head.turn + wob(2, 0.22) * 0.05, F.head.tilt + wob(3, 0.27) * 0.02 * live);
        // the eyes find the lens (with small saccades), or look away
        if (env && env.cam) {
          root.updateWorldMatrix(true, true);
          for (const e of eyes) {
            if (gaze === 'camera') e.lookAt(env.cam.position);
            else {
              const g = Array.isArray(gaze) ? gaze : [0.6, -0.1];
              e.rotation.set(-g[1] * 0.35, g[0] * 0.45, 0);
            }
            const sac = Math.floor(t * 1.7);
            e.rotateY((hash(seed, sac) - 0.5) * 0.05); // both eyes jump together
            e.rotateX((hash(seed + 5, sac) - 0.5) * 0.04);
            if (e.userData.look) e.userData.look(env.cam, env.key);
          }
        }
      },
    };
  }

  /** An animal: { root, update, head }. */
  function buildAnimal(kind, ctx) {
    const { T3, mat, o, rng } = ctx,
      A = animalParts(kind, o),
      key = kind + JSON.stringify(o.color || '') + (o.eyes || ''),
      furMat = REAL.mat('fur', { color: '#ffffff', vertexColors: true, sheen: 0.5, sheenColor: mixHex(A.coat, '#ffffff', 0.1), sssCol: '#ffcfa0', bump: 0.003, scale: 110, vary: 0.12 }),
      body = meshOf(T3, geometry(T3, key + ':body', A.body), furMat),
      head = meshOf(T3, geometry(T3, key + ':head', A.head), furMat),
      root = new T3.Group(),
      hp = new T3.Group(),
      hpos = new T3.Vector3(...A.headPivot);
    hp.position.copy(hpos);
    head.position.copy(hpos).multiplyScalar(-1);
    hp.add(head);
    root.add(body, hp);
    const len = (o.coat == null ? 1 : +o.coat) * A.fur.length,
      strands = strandsOn(ctx),
      // a groomed coat (styles/_hair.js): short and combed back and down; the shells are the fallback (`shells: true`)
      COAT = { dog: { style: 'fur-short', length: 0.03, width: 0.0016, gd: 4200, density: 1 }, cat: { style: 'fur-short', length: 0.02, width: 0.0012, gd: 5000, density: 1 }, horse: { style: 'fur-short', length: 0.01, width: 0.001, gd: 2500, density: 0.6 } }[kind],
      groom = (mesh, k, extra) => {
        if (strands) {
          const x = extra || {},
            g = ctx.hair(mesh, { style: COAT.style, color: 'surface', tip: '#f6efe4', length: COAT.length * (o.coat == null ? 1 : +o.coat) * (x.scale || 1), density: COAT.density, width: COAT.width, gd: COAT.gd, comb: [0, -0.6, -1], seed: 31 + k.length, region: x.mask || (() => 1), ...(x.droop ? { gravity: 1 } : {}) });
          mesh.parent.add(g);
          return;
        }
        const g = hairAPI().groom(mesh, Object.assign({ key: k, color: A.coat, tip: A.fur.tip, gloss: 0.3, length: len, droop: A.fur.droop, freq: A.fur.freq, lean: A.fur.lean, density: 1 - A.fur.thin }, extra));
        if (g) mesh.parent.add(g);
      };
    const near = (c, r) => (x, y, z) => (Math.hypot(x - c[0], y - c[1], z - c[2]) < r ? 0 : 1);
    groom(body, kind + 'body');
    groom(head, kind + 'head', { length: len * 0.6, scale: 0.6, mask: near(A.eyes.at, A.eyes.r * 1.4) });
    // eyes
    const seed = Math.floor(rng() * 1e5),
      eyes = [];
    for (const sx of [1, -1]) {
      const e = REAL.eyeball(T3, mat, A.eyes.r, A.eyes.color, seed, { iris: A.eyes.iris, pupil: A.eyes.pupil, glint: 0.1, sclera: '#3a2a22' });
      e.position.set(A.eyes.at[0] * sx, A.eyes.at[1], A.eyes.at[2]).sub(hpos);
      if (A.eyes.turn) e.rotation.y = A.eyes.turn * sx;
      if (A.eyes.slit && e.userData.pupil) e.userData.pupil.scale.x = A.eyes.slit;
      e.userData.rest = e.rotation.y;
      hp.add(e);
      eyes.push(e);
    }
    // the tail
    let tail = null;
    if (A.tail) {
      tail = new T3.Group();
      const tp = new T3.Vector3(...A.tailPivot),
        tm = meshOf(T3, geometry(T3, key + ':tail', A.tail), furMat);
      tail.position.copy(tp);
      tm.position.copy(tp).multiplyScalar(-1);
      tail.add(tm);
      root.add(tail);
      groom(tm, kind + 'tail', { length: len * (kind === 'horse' ? 10 : 1.6), scale: kind === 'horse' ? 12 : 1.6, droop: 1 });
    }
    const happy = o.mood === 'happy';
    return {
      root,
      head: { node: hp, at: [A.focus[0], A.focus[1] - A.headPivot[1], A.focus[2] - A.headPivot[2]], span: A.height * (kind === 'horse' ? 0.35 : 0.42) },
      update(t, env) {
        const br = Math.sin(t * (kind === 'cat' ? 1.6 : 1.2));
        body.scale.set(1 + br * 0.008, 1 + br * 0.006, 1);
        const nz = R.noise,
          wob = (k, s2) => (nz ? (nz.n1(t * s2, seed + k) - 0.5) * 2 : Math.sin(t * s2 + k));
        hp.rotation.set(wob(1, 0.25) * 0.06 + (kind === 'dog' ? Math.max(0, Math.sin(t * 0.9)) ** 8 * 0.05 : 0), wob(2, 0.2) * 0.22, wob(3, 0.3) * 0.05);
        if (tail) {
          if (kind === 'dog') tail.rotation.set(-0.5, Math.sin(t * (happy ? 13 : 3.2)) * (happy ? 0.55 : 0.18), 0);
          else tail.rotation.set(0.05, Math.sin(t * 1.1) * 0.2 + wob(4, 0.6) * 0.15, 0);
        }
        const cyc = (t + 1.7 + (seed % 13) * 0.2) % 4.1,
          bl = cyc < 0.15 ? Math.sin((cyc / 0.15) * PI) * 0.92 : 0;
        for (const e of eyes) {
          e.scale.y = 1 - bl;
          if (env && env.cam && e.userData.look) e.userData.look(env.cam, env.key);
        }
      },
    };
  }

  // ── the catalog ─────────────────────────────────────────────────────────
  const HUMAN_OPTS = 'options: { tone, age, build, hair, outfit, eyes, lips: true (speaks the say), act: \'auto\', face, gaze }';
  const human = (name, about) =>
    REAL.subject(name, {
      about: `${about}; a facial rig (visemes, blinks, brows, smile). ${HUMAN_OPTS}`,
      height: humanSpec(name, {}).H,
      wide: 0.42,
      cast: true,
      sizeOf: o => humanSpec(name, o || {}).H,
      focusOf: o => [0, +(humanSpec(name, o || {}).H * 0.9).toFixed(3), 0.1], // the eyes
      build: ctx => buildHuman(name, ctx),
    });
  human('man', 'a man in his thirties, standing: shirt, trousers, short hair, light stubble');
  human('woman', 'a woman in her thirties, standing: a dress, long hair');
  human('elder', 'an older man in his seventies: a coat, white hair, a lined face');
  human('child', 'a child of about eight: a T-shirt and jeans, a bob of dark hair');
  const animal = (name, about) => {
    const A = animalParts(name, {});
    REAL.subject(name, { about, height: A.height, wide: A.wide, turn: A.turn, focus: A.focus, cast: true, build: ctx => buildAnimal(name, ctx) });
  };
  animal('dog', 'a dog (a retriever) standing: short soft coat, floppy ears, wet nose, a tail that wags. options: { color: golden | black | chocolate | white | grey, eyes, mood: calm | happy }');
  animal('cat', 'a cat sitting upright, tail around its paws: slit pupils, a pink nose. options: { color: tabby | ginger | black | grey | white, eyes }');
  animal('horse', 'a horse standing in profile: sleek coat, dark mane and tail, a white star. options: { color: bay | chestnut | black | grey | white, eyes }');

  /** Build-time checks of a cast subject's options (realistic.js's validate calls it). */
  function validate(s, sc, where) {
    const out = [],
      o = (s && s.options) || {},
      name = s && s.object;
    if (!REAL.subjects[name] || !REAL.subjects[name].cast) return out;
    const isHuman = !!MEMBERS[name];
    if ((o.lips || o.act) && !isHuman) out.push(`${where}: subject ${name}: lips and act move a person's face — the cast's people are ${Object.keys(MEMBERS).join(', ')}`);
    if ((o.lips || o.act) && (sc.say == null || sc.say === '')) out.push(`${where}: subject ${name} options.${o.lips ? 'lips' : 'act'}: the face speaks / acts the scene's say, and the scene has no \`say\``);
    if (o.act != null && o.act !== 'auto' && o.act !== false) out.push(`${where}: subject ${name} options.act: 'auto' or false`);
    if (isHuman) {
      if (o.tone != null && !TONES[o.tone] && !/^#[0-9a-f]{6}$/i.test(o.tone)) out.push(`${where}: subject ${name} options.tone "${o.tone}" — one of ${Object.keys(TONES).join(' ')} or #rrggbb`);
      const hs = typeof o.hair === 'object' && o.hair ? o.hair.style : o.hair;
      if (hs != null && !['short', 'long', 'bob', 'bun', 'curly', 'buzz', 'bald'].includes(hs)) out.push(`${where}: subject ${name} options.hair "${hs}" — short long bob bun curly buzz bald, or { style, color, length, curl }`);
      if (typeof o.outfit === 'string' && !OUTFITS[o.outfit]) out.push(`${where}: subject ${name} options.outfit "${o.outfit}" — ${Object.keys(OUTFITS).join(' ')}, or { top, bottom, shoes, dress, sleeves }`);
      if (o.face && !Array.isArray(o.face)) for (const k of Object.keys(o.face)) if (!RIG.includes(k)) out.push(`${where}: subject ${name} options.face.${k} — the rig has ${RIG.join(' ')}`);
    }
    return out;
  }

  REAL.cast = { TONES, HAIR, EYES, OUTFITS, MEMBERS, COATS, RIG, MORPHS, EXPR, humanSpec, headParts, bodyParts, scalpMask, animalParts, visemeWeights, consonantAt, blinkAt, expressionAt, faceKeys, faceAt, morphAt, morphTargets, validate, STUB_HAIR, STUB_SKIN };
})(typeof window !== 'undefined' ? window.Reel : globalThis.Reel);
