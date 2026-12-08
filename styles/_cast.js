/*!
 * styles/_cast.js — the realistic cast: people and animals with faces that hold up in close-up (loaded by realistic.js)
 * ─────────────────────────────────────────────────────────────────────────────
 *   man · woman · elder · child · dog · cat · horse        shot: { subject: 'woman', … } or 'woman on studio, portrait'
 *
 * Every member is sculpted in code at init (Reel.real.sculpt: soft primitives → one signed distance field → a smooth
 * mesh), deterministically, and cached per spec: the same options give the same vertices. The proportions are data:
 * CANON (the head, in millimetres from the menton: the thirds, the eye line at half the head, the eye a fifth of the
 * face, the ears from the brow to the nose base, depths forward of the cornea — Farkas' anthropometry, [male, female]),
 * BODY (the figure: landmark heights as fractions of the stature, ANSUR II widths), BREED (the dog, cat and horse).
 * A person is a head (on a finer grid: about 3 mm), a body, and clothes — cloth meshes of the body's own parts inflated
 * by the cloth's thickness and cut at the neckline, cuffs and hem. The head has the brow ridge and jaw of its sex, a
 * nose with bridge, alae, columella and nostrils, lips with philtrum, cupid's bow, vermilion and tucked corners, ears with
 * helix, antihelix, concha, tragus and lobe, a neck with the sternocleidomastoids; inside the mouth the teeth on their
 * arches (dentalArch), gums, a tongue and a dark throat; almond lids with thickness (lidEdge), lashes, the tear line, the
 * caruncle; the eyeballs of styles/_models.js.
 *
 * THE FACIAL RIG. Every human head carries named blendshapes (morph targets computed as deformation fields over the
 * head's vertices, so they work on any topology the sculptor makes):
 *   jawOpen mouthClose mouthWide mouthRound mouthFV mouthTeeth smile browUp browDown squint      (morph targets)
 *   blinkL blinkR                                                                                  (the lids)
 * driven, all as pure functions of the scene time, by
 *   options.lips: true        the scene's say, through modules/kinetic.js's viseme track (the voice's level and colour
 *                             with recorded narration, the letters without), refined with consonant shapes (f v → FV,
 *                             s t d z n ch j → teeth) and smoothed over ±50 ms (coarticulation)
 *   automatic blinks          a seeded renewal process, 2.2–6.8 s apart (mean ≈ 4 s), doubles and half blinks; a speaker
 *                             blinks at the ends of phrases (blinkPlan, speechBlinks; options.blink: false: none)
 *   the face's small life     a slow drift of smile, brows and squint; a speaker's brow flashes on long words and the
 *                             breath before each phrase (lips part, the chest fills) — microAt (options.micro: false: none)
 *   options.act: 'auto'       expressions from modules/kinetic.js's acting rules (think, wow, wave, point, count)
 *                             — and (stage 14) the hands' gestures (gesturePlan: point, open palms, count, beats on the
 *                             stressed words) and the text's emotion (emotionPlan: a grimace, one brow up, a warm smile);
 *                             options.gestures / options.emotion: 'auto' or false, each on its own
 *   options.face              a held expression { smile: 0.4, browUp: 0.2, … } or keys [[time, { … }], …]
 *   options.gaze              'camera' (default: the eyes find the lens) · 'conversation' (a speaker looks away at a phrase's start) · 'away' 'down' 'up' 'left' 'right' 'side' · [x, y] (head-relative, −1…1) · { at } · { subject: n } · a track (eyeDriver)
 *
 * OPTIONS of a person: { tone, age, build, hair, outfit, eyes, lips, act, face, gaze, blink, beard }
 *   tone    porcelain fair light medium olive tan brown dark deep, or a hex colour
 *   age     a number of years (default by member: man 34, woman 31, elder 74, child 8) — it greys the hair and ages the face
 *   build   slim · average · heavy, or 0…1
 *   hair    short · long · bob · bun · curly · buzz · bald, or a groom spec { style, color, length, curl }
 *   outfit  casual · shirt · tee · dress · skirt · coat · suit · jacket · stripes · check, or { base, top, bottom, shoes,
 *           accent, pattern / bottomPattern: plain · stripes · check · denim, dress: true, skirt: 'mini' | 'knee' | 'midi',
 *           skirtColor, legs (the tights' colour), coat: true, sleeves } — without it, options.seed picks
 *           one from the member's WARDROBE (so a crowd does not dress alike), else the member's own
 *   eyes    brown hazel green blue grey amber, or a hex colour
 * OPTIONS of an animal: { color, eyes, coat (fur length ×), mood: 'calm' | 'happy' (a dog's tail) }
 *
 * THE MAKEHUMAN BODY. When build.py embeds assets/makehuman/human.glb (tools/makehuman.py: MakeHuman's CC0 hm08 mesh,
 * its helpers, default skeleton and skin weights, macro and expression targets) — it does for every realistic video that
 * names a person — the people are that mesh instead of the sculpture: MakeHuman's macro targets weighted as its
 * humanmodifier.py weighs them (sex → gender, age → child · young · old, tone or options.ethnicity → the african / asian /
 * caucasian mix, build → weight, options.muscle), skinned to its skeleton (arms lowered from the A pose; breath, weight
 * shift and head turns move the bones), the rig's channels through its expression units (MH_UNITS), its teeth, tongue and
 * tights / skirt helpers (the clothes), the eyeballs of styles/_models.js where its eye helpers are, strands grown on the
 * scalp and the brows. options.body: 'sculpt' keeps the sculpted person.
 *
 * THE VITRUVIAN CAST. When build.py embeds assets/vitruvian/<member>.glb (tools/vitruvian.py: CharMorph's CC0 Vitruvian
 * character, morphed per member — sex, age, body type, a little asymmetry — finalized with its rigify rig, fitted with Hope's
 * CC0 Pants and Shirt, the facial keys baked to the ARKit 52 and the 14 Oculus visemes, packed by gltfpack) and the shared
 * skin maps (vitruvian/maps: light and dark albedo, roughness, normal, an aged normal, the mouth), the four people are that
 * body: tone blends the light and the dark albedo, age > 55 takes the aged relief, outfit colours the shirt and pants, hair
 * is grown on its scalp with Reel.real.hair, eyes are the eyeballs of styles/_models.js at its eye centres; the rig's
 * channels drive its blendshapes through VIT_RIG, breath, sway and head turns move its DEF bones. options.base: 'makehuman'
 * keeps the MakeHuman body, 'sculpt' (or body: 'sculpt') the sculpture; an adult given an age under 14 is MakeHuman's.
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
  // Outfits: colours, the fabric's pattern (plain stripes check denim), and the cut — `dress` / `skirt` (a skirt mesh from
  // the waist: 'mini' 'knee' 'midi', over tights in `legs`); `coat: true` is a heavier cloth (the sculpted body's coat).
  const OUTFITS = {
    casual: { top: '#3d5a73', bottom: '#33496a', bottomPattern: 'denim', shoes: '#1d1a18', sleeves: 'long' },
    shirt: { top: '#e9e4da', bottom: '#2f3440', shoes: '#211a16', sleeves: 'long' },
    tee: { top: '#d9a02b', bottom: '#3b5f8a', bottomPattern: 'denim', shoes: '#2f3a55', sleeves: 'short' },
    dress: { top: '#7a2e3a', dress: true, skirt: 'knee', legs: '#2a2226', shoes: '#2a1d18', sleeves: 'short' },
    coat: { top: '#6b5a45', bottom: '#3f3f44', shoes: '#241c16', sleeves: 'long', coat: true },
    stripes: { top: '#24324a', accent: '#ece6da', pattern: 'stripes', bottom: '#b9a582', shoes: '#3a2a20', sleeves: 'long' },
    check: { top: '#9b2f2a', accent: '#1f2a24', pattern: 'check', bottom: '#2f4a6b', bottomPattern: 'denim', shoes: '#4a3524', sleeves: 'long' },
    suit: { top: '#2e3138', bottom: '#2e3138', shoes: '#141210', sleeves: 'long', coat: true },
    skirt: { top: '#ece4d6', skirt: 'midi', skirtColor: '#2b3a5a', legs: '#c9a58c', shoes: '#3b2618', sleeves: 'long' },
    jacket: { top: '#5b6b3c', bottom: '#33496a', bottomPattern: 'denim', shoes: '#2a201a', sleeves: 'long', coat: true },
  };
  // what a person wears when options.seed is given and options.outfit is not: a wardrobe per member, picked by the seed
  const WARDROBE = {
    man: ['casual', 'shirt', 'stripes', 'check', 'suit', 'jacket'],
    woman: ['dress', 'skirt', 'stripes', 'casual', 'jacket', 'coat'],
    elder: ['coat', 'shirt', 'check', 'suit'],
    child: ['tee', 'stripes', 'check', 'casual'],
  };
  const PATTERNS = ['plain', 'stripes', 'check', 'denim'];
  // where a skirt's hem falls: 0 the crotch, 1 the knee, 2 the ankle
  const SKIRTS = { mini: 0.45, knee: 1.08, midi: 1.55 };
  const hemAt = (h, crotch, knee, ankle) => (h <= 1 ? lerp(crotch, knee, h) : lerp(knee, ankle, h - 1));
  /**
   * A fabric's pattern painted on a 2D context of size n (one tile; the texture repeats it): plain, stripes (bands of the
   * accent), check (a plaid of two crossing band sets), denim (a twill of light diagonals over the base). Seeded, pure.
   */
  function garmentPattern(g, n, pattern, base, accent, seed = 1) {
    const rnd = k => hash(seed, k);
    g.fillStyle = base;
    g.fillRect(0, 0, n, n);
    if (pattern === 'stripes') {
      g.fillStyle = accent;
      for (let y = 0; y < n; y += n / 4) g.fillRect(0, y, n, n / 12);
    } else if (pattern === 'check') {
      g.globalAlpha = 0.55;
      g.fillStyle = accent;
      for (let k = 0; k < 2; k++) {
        g.fillRect(k * n / 2, 0, n / 6, n);
        g.fillRect(0, k * n / 2, n, n / 6);
      }
      g.globalAlpha = 0.35;
      g.fillStyle = mixHex(base, '#ffffff', 0.6);
      for (let k = 0; k < 2; k++) {
        g.fillRect(k * n / 2 + n / 3, 0, n / 48, n);
        g.fillRect(0, k * n / 2 + n / 3, n, n / 48);
      }
      g.globalAlpha = 1;
    } else if (pattern === 'denim') {
      g.strokeStyle = mixHex(base, '#e8eef5', 0.32);
      g.lineWidth = n / 96;
      g.globalAlpha = 0.6;
      for (let k = -n; k < n; k += n / 24) {
        g.beginPath();
        g.moveTo(k, n);
        g.lineTo(k + n, 0);
        g.stroke();
      }
      g.globalAlpha = 1;
      for (let k = 0; k < 900; k++) {
        g.fillStyle = rnd(k) < 0.5 ? mixHex(base, '#ffffff', 0.25) : mixHex(base, '#000000', 0.25);
        g.fillRect(rnd(k + 1e4) * n, rnd(k + 2e4) * n, n / 128, n / 40);
      }
    }
  }
  /**
   * The rings of a skirt from the body it hangs on → [{ y, rx, zf, zb }] top to hem. `band(y)` gives
   * the garment underneath at height y as { rx, zf, zb } (half-width, front and back depth from the centre, metres) or
   * null; below the widest ring the cloth hangs: no ring is narrower than the one above it; `ease` is the gap, `flare`
   * how much wider the hem is than where it hangs from. Pure.
   */
  function skirtRings(band, top, hem, n, ease = 0.012, flare = 0.05) {
    const out = [];
    let rx = 0,
      zf = 0,
      zb = 0;
    for (let j = 0; j <= n; j++) {
      const t = j / n,
        y = lerp(top, hem, t),
        b = band(y) || { rx, zf, zb };
      rx = Math.max(rx, b.rx);
      zf = Math.max(zf, b.zf);
      zb = Math.max(zb, b.zb);
      const fl = flare * Math.pow(t, 1.3);
      out.push({ y, t, rx: rx + ease + fl, zf: zf + ease + fl * 0.8, zb: zb + ease + fl * 0.8 });
    }
    return out;
  }
  const OUTFIT_KEYS = ['base', 'top', 'bottom', 'shoes', 'accent', 'pattern', 'bottomPattern', 'dress', 'skirt', 'skirtColor', 'legs', 'coat', 'sleeves'];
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
      worn = o.outfit == null && o.seed != null ? (WARDROBE[kind] || WARDROBE.man)[Math.abs(Math.floor(+o.seed || 0)) % (WARDROBE[kind] || WARDROBE.man).length] : M.outfit,
      outfitIn = typeof o.outfit === 'object' && o.outfit ? Object.assign({}, OUTFITS[o.outfit.base] || OUTFITS[worn], o.outfit) : OUTFITS[o.outfit] || OUTFITS[worn],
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
      hair: { style: hairIn.style || M.hair, color: hairColor, length: hairIn.length == null ? 1 : +hairIn.length, curl: hairIn.curl == null ? (hairIn.style === 'curly' ? 1 : 0) : +hairIn.curl, ...Object.fromEntries(['flyaway', 'patchy', 'strandVar', 'shiftVar'].filter(k => hairIn[k] != null).map(k => [k, +hairIn[k]])) },
      outfit: Object.assign({ top: '#556070', bottom: '#2b2f38', shoes: '#1d1a18', sleeves: 'long' }, outfitIn),
      beard: o.beard == null ? M.beard : o.beard === true ? 0.7 : +o.beard || 0,
      stoop: age > 65 ? clamp((age - 65) / 25) : 0,
    };
  }

  // ── the head, from the anthropometric canons ─────────────────────────────
  // Face units: menton (the underside of the chin) at y 0.655, the vertex at 1.45, the face toward +z; the head turns on
  // the neck. A face unit is 230 mm of a real adult head (menton–vertex, Farkas 1994), so MM turns the canon's millimetres
  // into face units. Heights are measured up from the menton, depths forward of the cornea's apex (CORNEA_Z), half widths
  // from the midline. [male, female] where the sexes differ; every value is a population mean of young adults.
  const MM = 0.795 / 230,
    Y0 = 0.655,
    CORNEA_Z = 0.2965;
  const CANON = {
    // heights (mm above the menton). The classical thirds: trichion–glabella ≈ glabella–subnasale ≈ subnasale–menton
    // (≈ 62 mm each); the eye line halves the head; the stomion sits a third of the way down the lower face; the ear
    // spans the brow to the nose base.
    trichion: 186, // the hairline
    brow: 133, // the eyebrow's lower edge over the pupil
    glabella: 127,
    nasion: 120, // the root of the nose, in the eyes' inner corners' line
    eye: 115, // half of 230: the eye line
    tip: 74, // pronasale, the nose tip
    subnasale: 65, // the nose base
    stomion: 45, // where the lips meet: sn–sto ≈ 20 mm, the upper lip
    sulcus: 29, // the mentolabial fold under the lower lip
    pogonion: 13, // the chin's most forward point
    gonion: 55, // the jaw's angle
    earTop: 131, // ≈ the brow
    earLobe: 66, // ≈ the nose base: the ear is 62–65 mm long
    condyle: 104, // the jaw's hinge, in front of the ear
    // half widths (mm from the midline)
    head: [76, 72], // eu–eu 152 / 144 mm: the skull's breadth
    zygion: [66, 62], // the cheekbones: the face's width (132 / 124 mm)
    gonionW: [51, 46], // the jaw's angles (102 / 92 mm): a man's jaw is square, a woman's tapers
    eyeX: 31.5, // half the interpupillary distance (63 mm)
    endocanthion: 16, // the inner corners: 32 mm apart, one eye's width
    exocanthion: 46, // the outer corners: the opening is 30 mm wide, a fifth of the face's width
    alar: [17, 15.5], // the nostril wings: 34 / 31 mm, about the inner corners' distance
    cheilion: [26, 24.5], // the mouth corners: 52 / 49 mm, under the irises' inner edges
    neck: [60, 52], // the neck's half width with the sternocleidomastoids
    // depths (mm forward of the cornea's apex; negative behind it)
    glabellaZ: [10, 5], // the brow ridge: a man's stands proud of the eye
    nasionZ: [7, 5],
    tipZ: [24, 21], // the nose's projection (pronasale ≈ 2/3 of the nose's 50 mm length in front of the alar crease)
    subnasaleZ: 14,
    labraleSZ: [16, 17], // the upper lip's front
    labraleIZ: [13, 14], // the lower lip's front
    sulcusZ: 4,
    pogonionZ: [4, 1], // the chin
    zygionZ: -14, // the cheekbone's front
    gonionZ: -70,
    tragusZ: -78, // the ear's front
    // lips (mm): the vermilion's height and the mouth's depth
    vermilionS: [7.5, 9], // the upper red lip
    vermilionI: [9.5, 11], // the lower red lip
    // the eyeball: 24 mm across (a child's is nearly the adult's size: a child's eyes look large)
    eyeball: 12,
  };
  const sexed = (v, f) => (Array.isArray(v) ? lerp(v[0], v[1], f) : v);
  const hY = mm => Y0 + mm * MM, // a height → face units
    hZ = mm => CORNEA_Z + mm * MM; // a depth → face units
  const MOUTH = { y: +hY(CANON.stomion).toFixed(4), z: +hZ(15).toFixed(4), w: +(25.5 * MM).toFixed(4) }; // the line between the lips, its depth, half its width
  const JAW = [0, +hY(CANON.condyle).toFixed(4), +hZ(-62).toFixed(4)]; // the jaw's hinge (the condyle)
  const EYE = { x: +(CANON.eyeX * MM).toFixed(4), y: +hY(CANON.eye).toFixed(4), z: +(CORNEA_Z - CANON.eyeball * MM).toFixed(4), r: +(CANON.eyeball * MM).toFixed(4) };

  /** How far a child is from adulthood: 0 an adult (14 and up) … 1 a four-year-old. Pure. */
  const kidOf = sp => (sp.child ? clamp((14 - sp.age) / 10) : 0);
  /** The cranium's scale against the adult's: a child's brain case is nearly grown while its face is small. Pure. */
  const craniumOf = sp => 1 + kidOf(sp) * 0.22;
  /** The head's height in face units, menton to vertex (0.795 for an adult; more for a child's larger cranium). Pure. */
  const headSpan = sp => +(1.14 + kidOf(sp) * 0.03 + 0.31 * craniumOf(sp) - Y0).toFixed(4);
  /**
   * The external ear, in its own plane: helix (the rolled rim) from the crus over the top and down the back, the antihelix
   * (the inner Y ridge), the concha (the bowl round the canal), the tragus and the lobe — as parts. (u back, v up, w out)
   * in mm, mapped onto the head's side with the ear's flare and its backward tilt. Pure.
   */
  function earParts(skin, sk, old, skullX) {
    const len = 1 + old * 0.12, // ears keep growing: an old man's are longer
      vc = (CANON.earTop + CANON.earLobe) / 2,
      O = [skullX * 0.84, hY(vc), hZ(CANON.tragusZ) + 0.004],
      fl = 0.32, // the ear stands 18° out from the head at its back
      tilt = 0.26, // and leans back 15°
      P = (u, v, w) => {
        u *= MM;
        v *= MM * len;
        w *= MM;
        const uu = u * Math.cos(tilt) + v * Math.sin(tilt),
          vv = -u * Math.sin(tilt) + v * Math.cos(tilt);
        return [+(O[0] + uu * Math.sin(fl) + w * Math.cos(fl)).toFixed(4), +(O[1] + vv).toFixed(4), +(O[2] - uu * Math.cos(fl) + w * Math.sin(fl)).toFixed(4)];
      },
      chain = (pts, r0, r1, w, k) =>
        pts.slice(1).map((p, i) => ({ s: 'cap', at: P(pts[i][0], pts[i][1], w), to: P(p[0], p[1], w), r: [lerp(r0, r1, i / (pts.length - 1)) * MM, lerp(r0, r1, (i + 1) / (pts.length - 1)) * MM], color: skin, k, mirror: true })),
      // the helix's path (mm): from the crus above the canal, up and over, down the back to the lobe
      helix = [[2, 6], [3, 18], [9, 28], [19, 32], [27, 26], [31, 14], [31, 0], [28, -12], [22, -22]],
      out = [];
    // the ear's body: a plate fanned from the concha to the rim, thin at the edge
    for (const h of helix) out.push({ s: 'cap', at: P(12, 2, 1.5), to: P(h[0] * 0.92 + 1, h[1] * 0.92, 3), r: [7 * MM, 3.4 * MM], color: skin, k: 0.008, mirror: true });
    out.push(...chain(helix, 2.6, 2.2, 5, 0.006)); // the rolled rim
    out.push(...chain([[21, 18], [22, 8], [18, -4], [13, -12]], 2.2, 2.0, 4.5, 0.006)); // the antihelix…
    out.push(...chain([[21, 18], [10, 22]], 1.8, 1.6, 4, 0.006)); // …and its upper crus
    out.push({ s: 'ell', at: P(17, -25, 2), r: [7.5 * MM, 8 * MM * len, 3.2 * MM], color: skin, k: 0.008, mirror: true }); // the lobe
    out.push({ s: 'sph', at: P(1, -6, 5), r: 4.5 * MM, color: skin, k: 0.006, mirror: true }); // the tragus
    out.push({ s: 'sph', at: P(12, -3, 9), r: 8.5 * MM, cut: true, k: 0.005, mirror: true }); // the concha
    out.push({ s: 'sph', at: P(5, -5, 1), r: 3.2 * MM, cut: true, k: 0.004, mirror: true }); // the canal
    out.push({ s: 'sph', at: P(15, 15, 8), r: 5 * MM, cut: true, k: 0.004, mirror: true }); // the fossa inside the rim
    out.push({ s: 'ell', at: P(14, 0, 4), r: [16 * MM, 26 * MM, 6 * MM], color: mixHex(skin, '#c9606a', 0.25), paint: 0.4, blend: 0.02, mirror: true }); // thin skin: the light shines through it red
    return out;
  }

  /** The sculpture of a head for a spec: { parts, min, max }. Pure. */
  function headParts(sp, opt = {}) {
    const f = sp.sex,
      m = 1 - f,
      kid = kidOf(sp), // 0 an adult … 1 a four-year-old
      old = clamp((sp.age - 45) / 35), // 0 … 1 at 80: the face sags and thins
      b = sp.build,
      skin = sp.skin,
      C = CANON,
      S = v => sexed(v, f),
      lipFull = (1 + f * 0.12 + kid * 0.1) * (1 - old * 0.35), // lips thin with age
      lip = mixHex(mixHex(skin, '#a3525a', 0.42 + f * 0.06), '#000000', 0.06 + old * 0.06),
      hair = sp.hair.color,
      sk = craniumOf(sp), // a child's cranium is large against its face (the face grows into it)
      fc = 1 - kid * 0.12, // and the face is small: a short nose, a small jaw
      x = mm => mm * MM,
      sag = old * 0.012, // soft tissue slides down with age
      eyeY = EYE.y,
      sto = MOUTH.y,
      sn = hY(C.subnasale - kid * 4),
      tipY = hY(C.tip - kid * 4) - sag * 0.6,
      tipZ = hZ(S(C.tipZ) - kid * 6 + old * 2),
      nW = x(S(C.alar)) * fc * (1 + old * 0.08),
      mW = MOUTH.w * fc,
      gW = x(S(C.gonionW)) * fc * (1 + b * 0.08),
      zyW = x(S(C.zygion)) * (1 + b * 0.04),
      chinZ = hZ(S(C.pogonionZ) - kid * 4),
      parts = [
        // the cranium (a man's broader), and the face's mass in front of it: the planes the features sit on
        { s: 'ell', at: [0, 1.14 + kid * 0.03, -0.03], r: [x(S(C.head)) * 1.05 * sk, 0.31 * sk, 0.32 * sk], color: skin },
        { s: 'ell', at: [0, 0.97, 0.06], r: [zyW * 1.03 * fc, 0.27 * fc, 0.25 * fc], color: skin, k: 0.1 },
        // the jaw: a soft mass, then the mandible's body from the chin to the angle (square in a man, tapering in a woman)
        { s: 'ell', at: [0, 0.79 - sag, 0.1], r: [gW * (1.05 - f * 0.12) * (1 + old * 0.04), 0.13 * fc - f * 0.01, 0.18], color: skin, k: 0.09 + f * 0.03 },
        { s: 'cap', at: [x(16), hY(14), chinZ - x(12)], to: [gW - x(10), hY(C.gonion) + old * 0.006, hZ(C.gonionZ)], r: [x(12 + m * 2), x(12 + m * 5) * (1 + b * 0.2)], color: skin, k: 0.05 + f * 0.02, mirror: true },
        // the dental arch under the lips: the mouth's gentle muzzle
        { s: 'ell', at: [0, sto + 0.006, hZ(-10)], r: [x(26) * fc, 0.07 * fc, 0.06], color: skin, k: 0.08 },
        // the chin: a man's broad and square, a woman's small and rounded, a child's soft
        { s: 'sph', at: [0, hY(C.pogonion + 7), chinZ - x(20)], r: x(20 - f * 3 - kid * 4), color: skin, k: 0.07 },
        { s: 'sph', at: [x(8), hY(C.pogonion), chinZ - x(9)], r: x(8 + m * 2) * fc, color: skin, k: 0.03, mirror: true }, // the mental tubercles
        // the brow ridge and the glabella: heavy in a man, all but absent in a woman and a child
        { s: 'ell', at: [x(29), hY(C.glabella + 2 + f * 2), hZ(S(C.glabellaZ) - 16)], r: [x(25), x(9.5 - f * 2 - kid * 2), x(16)], color: skin, k: 0.05, mirror: true, rot: [0, 0, -0.1] },
        { s: 'sph', at: [0, hY(C.glabella), hZ(S(C.glabellaZ) - 12 - kid * 4)], r: x(12), color: skin, k: 0.04 },
        // the orbits: room for the eyeball and the lids, and the fold of skin over the upper lid's crease
        { s: 'ell', at: [EYE.x, eyeY + x(1.5), hZ(2)], r: [x(15), x(12 + f), x(15)], cut: true, k: 0.02, mirror: true },
        { s: 'ell', at: [EYE.x + x(1), eyeY + x(11) - sag * 0.4, hZ(-6)], r: [x(15), x(3 + old * 2), x(7)], color: skin, k: 0.016, mirror: true }, // the lid fold (heavier with age)
        // the cheekbones (zygomas) and the cheek's fat pad: fuller in a woman, round in a child, falling with age
        { s: 'ell', at: [zyW * 0.66, eyeY - x(22), hZ(-34)], r: [x(26 + b * 3), x(22), x(26)], color: skin, k: 0.09, mirror: true },
        { s: 'ell', at: [x(31), eyeY - x(32) - sag * 1.5, hZ(-21)], r: [x(16 + f * 6 + kid * 6), x(17 + f * 2 + kid * 3), x(14 + f * 4 + kid * 4)], color: skin, k: 0.07, mirror: true },
        // the nose: root, bridge (concave in a child), side walls, the tip's domes, the alar wings, the columella, nostrils
        { s: 'cap', at: [0, hY(C.nasion), hZ(S(C.nasionZ) - kid * 3)], to: [0, tipY + x(6), tipZ - x(5)], r: [x(6.5 - kid * 1.5), x(7.5 + m)], color: skin, k: 0.025 },
        { s: 'cap', at: [x(6), hY(C.nasion - 6), hZ(S(C.nasionZ) - 8)], to: [nW * 0.7, sn + x(8), hZ(6)], r: [x(4), x(6.5)], color: skin, k: 0.03, mirror: true },
        { s: 'sph', at: [x(4), tipY, tipZ - x(6.5)], r: x(6.5 + m * 0.8 + old * 0.8) * fc, color: skin, k: 0.014, mirror: true },
        { s: 'ell', at: [nW - x(5), sn + x(5), hZ(7)], r: [x(6), x(5.5), x(7.5)], color: skin, k: 0.012, mirror: true }, // the alae
        { s: 'cap', at: [0, tipY - x(5), tipZ - x(8)], to: [0, sn + x(1), hZ(C.subnasaleZ - 2)], r: [x(3.6), x(3.4)], color: skin, k: 0.008 }, // the columella
        { s: 'ell', at: [x(6.5) * fc, sn + x(2.5) - kid * x(1), hZ(C.subnasaleZ + 6) - kid * x(7)], r: [x(3.6), x(2.2), x(6)], cut: true, k: 0.005, mirror: true, rot: [0.3, 0.35, 0] }, // the nostrils, seen from below
        { s: 'sph', at: [nW + x(0.5), sn + x(7), hZ(3)], r: x(2.5), cut: true, k: 0.008, mirror: true }, // the alar crease
        // the lips. The upper lip: the skin from the nose down, the philtrum's two columns and the groove between, the red
        // lip with its cupid's bow and its tubercle; the lower lip fuller; the corners tucked in; the fold under the lip
        { s: 'ell', at: [0, sto + x(12), hZ(4)], r: [mW * 1.05, x(15), x(12)], color: skin, k: 0.03 },
        { s: 'cap', at: [x(5), sn - x(2), hZ(C.subnasaleZ - 1)], to: [x(6), sto + x(8), hZ(S(C.labraleSZ) - 2)], r: [x(2.2), x(2.8)], color: skin, k: 0.008, mirror: true },
        { s: 'cap', at: [mW * 0.98, sto, hZ(-6)], to: [x(7), sto + x(S(C.vermilionS) * 0.62) * lipFull, hZ(S(C.labraleSZ) - 4)], r: [x(1.4), x(4.2) * lipFull], color: skin, k: 0.012, mirror: true, lip: true },
        { s: 'ell', at: [0, sto + x(3.2) * lipFull, hZ(S(C.labraleSZ) - 4.5)], r: [x(8), x(4.6) * lipFull, x(4.5)], color: skin, k: 0.008 }, // the tubercle
        { s: 'cap', at: [mW * 0.96, sto - x(0.5), hZ(-6)], to: [x(10), sto - x(S(C.vermilionI) * 0.5) * lipFull, hZ(S(C.labraleIZ) - 5.5)], r: [x(1.5), x(5.6) * lipFull], color: skin, k: 0.016, mirror: true, lip: true },
        { s: 'sph', at: [mW + x(1.5), sto, hZ(-3)], r: x(2.6), cut: true, k: 0.01, mirror: true }, // the corners tuck in (the modiolus)
        { s: 'ell', at: [0, hY(C.sulcus + 2) - sag * 0.3, hZ(C.sulcusZ + 4)], r: [x(17), x(3.5), x(4)], cut: true, k: 0.014 }, // the mentolabial fold
        { s: 'ell', at: [0, sn - x(7), hZ(C.subnasaleZ + 3)], r: [x(2.5), x(8), x(2)], cut: true, k: 0.008 }, // the philtrum's groove
        { s: 'ell', at: [0, sto, hZ(8)], r: [mW, x(1.6 - kid * 0.6), x(14)], cut: true, k: 0.005 }, // the mouth: a slit…
        { s: 'ell', at: [0, sto - x(3), hZ(-16)], r: [mW * 0.92, x(13), x(19)], cut: true, k: 0.012 }, // …into the mouth
        { s: 'ell', at: [0, sto - x(3), hZ(-16)], r: [mW, x(15), x(22)], color: '#3a1518', paint: 0.97, blend: 0.006 }, // its walls: dark and wet
        // the nasolabial fold: the cheek meets the lip in a crease (deep with age)
        { s: 'cap', at: [nW + x(3), sn + x(6), hZ(-1)], to: [mW + x(6), sto - x(4), hZ(-6)], r: [x(1.6 + old * 0.9), x(1.2 + old * 0.8)], cut: true, k: 0.012 + old * 0.008, mirror: true },
        // the neck: the column, the two sternocleidomastoids from behind the ear to the breastbone, a man's larynx
        { s: 'cap', at: [0, hY(40), -0.06], to: [0, 0.44, -0.035], r: [x(S(C.neck)) * 0.82 * (1 + b * 0.1), x(S(C.neck)) * 0.9 * (1 + b * 0.1)], color: skin, k: 0.07 },
        { s: 'cap', at: [x(S(C.head)) * 0.72, hY(70), hZ(-108)], to: [x(12), 0.45, hZ(-62)], r: [x(9 + m * 2), x(8 + m)], color: skin, k: 0.06, mirror: true },
        { s: 'box', at: [0, 0.18, 0], r: [1, 0.25, 1], round: 0, cut: true, k: 0.02 }, // cut under the neck (inside the body)
        // blood under thin skin and the shadows of the face, painted
        { s: 'ell', at: [x(34), eyeY - x(30), hZ(-4)], r: [x(20), x(16), x(14)], color: mixHex(skin, '#c9606a', 0.35), paint: 0.28 + f * 0.1 + kid * 0.12, blend: 0.05, mirror: true }, // the cheeks
        { s: 'ell', at: [0, tipY, tipZ - x(8)], r: [x(11), x(14), x(10)], color: mixHex(skin, '#c9606a', 0.22), paint: 0.3, blend: 0.03 }, // the nose's tip
        { s: 'ell', at: [EYE.x, eyeY - x(9), hZ(-3)], r: [x(14), x(5), x(10)], color: mixHex(skin, '#5a3a4a', 0.28), paint: 0.2 + old * 0.25, blend: 0.025, mirror: true }, // under the eyes
        { s: 'ell', at: [EYE.x, eyeY + x(8), hZ(-3)], r: [x(14), x(4), x(10)], color: mixHex(skin, '#6a4048', 0.18), paint: 0.3, blend: 0.02, mirror: true }, // the lid's crease
        { s: 'ell', at: [x(6.5) * fc, sn + x(2.5) - kid * x(1), hZ(C.subnasaleZ + 6) - kid * x(7)], r: [x(4.5), x(3), x(6.5)], color: '#2a1414', paint: 0.85 * (1 - kid * 0.7), blend: 0.004, mirror: true }, // inside the nostrils
        ...earParts(skin, sk, old, x(S(C.head)) * 1.03 * sk),
      ];
    // the red lips: the same shapes, a little larger, as paint — the vermilion border is a sharp line
    for (const p of parts.slice()) if (p.lip) parts.push(Object.assign({}, p, { color: lip, paint: 0.94, blend: 0.003, k: undefined, r: p.r.map(v => v + x(0.7)) }));
    parts.push({ s: 'ell', at: [0, sto + x(3.2) * lipFull, hZ(S(C.labraleSZ) - 4.5)], r: [x(8.6), x(5.2) * lipFull, x(5)], color: lip, paint: 0.92, blend: 0.0035 });
    if (m > 0.4 && !kid) parts.push({ s: 'ell', at: [0, hY(-32), hZ(-50)], r: [x(7 * m), x(14 * m), x(5 * m)], color: skin, k: 0.08 }); // the Adam's apple
    if (old > 0)
      parts.push(
        { s: 'ell', at: [gW * 0.78, hY(C.gonion - 16) - sag, hZ(-40)], r: [x(12), x(10) * (0.5 + old * 0.6), x(14)], color: skin, k: 0.07, mirror: true }, // jowls
      );
    if (sp.beard > 0) {
      const stub = mixHex(skin, sp.age > 50 ? '#8a8a8a' : '#20242a', 0.55);
      parts.push(
        { s: 'ell', at: [0, hY(28), hZ(-40)], r: [gW * 1.15, x(42), x(62)], color: stub, paint: sp.beard * 0.6, blend: 0.03 },
        { s: 'ell', at: [0, sto + x(13), hZ(14)], r: [mW * 1.05, x(6), x(9)], color: stub, paint: sp.beard * 0.55, blend: 0.01 },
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
    parts.push({ s: 'ell', at: [EYE.x, hY(C.brow + 4 + f * 2), hZ(S(C.glabellaZ) - 4)], r: [x(26 - f * 3), x(4.5 - f * 1.2), x(10)], color: brow, paint: opt.strands ? 0.35 : 0.85, blend: 0.01, mirror: true, rot: [0, 0, -0.08 - f * 0.1] });
    const top = Math.max(hs === 'curly' ? 1.6 : hs === 'bun' ? 1.5 : 1.52, Y0 + headSpan(sp) + (hs === 'curly' ? 0.15 : 0.07));
    return { parts, min: [-0.4 * sk, 0.38, -0.47 * sk], max: [0.4 * sk, top, 0.46], warp: old > 0.25 ? foreheadLines(old) : null };
  }
  /** An old forehead's horizontal lines, as a relief on the distance field (face units; 0 off the forehead). Pure. */
  function foreheadLines(old) {
    const amp = 0.0018 * old;
    return (x, y, z) => (z > 0.18 && y > 1.12 && y < 1.3 && Math.abs(x) < 0.16 ? amp * Math.max(0, Math.sin((y - 1.12) * 260)) ** 3 * sm(0.16, 0.09, Math.abs(x)) * sm(1.12, 1.15, y) * sm(1.3, 1.26, y) : 0);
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

  // ── the eyelids and the teeth: shapes as pure data ───────────────────────
  // The lids' opening, as the polar angle (from +y, about the eyeball's centre) of a lid's edge at azimuth φ round the
  // eyeball (0 straight ahead; x = sin φ). An almond, not a circle: the upper lid's edge stands `up` rad above the pupil, so
  // it covers the iris's top 1–2 mm; the lower one just touches the iris's bottom; the corners meet at ±span (the outer
  // one `tilt` higher: the canthal tilt of 4°). With 12 mm of eyeball an opening is ≈ 27 × 10 mm.
  const LID = { span: 1.42, up: 0.36, lo: 0.47, tilt: 0.07 };
  /** θ of the upper (or lower) lid's edge at φ; `outer` is the sign of φ toward the outer corner. Pure. */
  function lidEdge(phi, upper, outer = 1) {
    const u = clamp(Math.abs(phi) / LID.span),
      c = Math.cos((u * PI) / 2) ** 0.8,
      corner = PI / 2 + 0.05 - (phi * outer > 0 ? LID.tilt * u : 0);
    return upper ? lerp(corner, PI / 2 - LID.up, c) : lerp(corner, PI / 2 + LID.lo, c);
  }
  // The teeth, 7 a side (central and lateral incisors, canine, two premolars, two molars): crown widths and heights in mm
  // (Wheeler's dental anatomy, means), laid along an elliptic arch — half width at the molars `A`, depth from the incisors'
  // faces to the molars `B` — the lower arch inside the upper (the overjet) and its edges above the upper's (the overbite).
  const TEETH = {
    upper: { w: [8.5, 6.5, 7.5, 7, 6.5, 10, 9], h: [10.5, 9, 10, 8.5, 7.5, 7, 6.5], d: [7, 6, 8, 9, 9, 11, 10.5], A: 27, B: 40, edge: -2.5, front: 3 }, // the upper incisors show 2–3 mm under a parted lip
    lower: { w: [5, 5.5, 7, 7, 7, 11, 10.5], h: [9, 9, 10, 8, 8, 7.5, 7], d: [6, 6, 7.5, 8, 8, 10.5, 10], A: 24.5, B: 37, edge: -0.6, front: -1.5 },
  };
  /** The crowns of one arch: [{ x, y, z, w, h, d, rot }] in face units (the right side; mirror x for the left). Pure. */
  function dentalArch(upper, scale = 1) {
    const T = TEETH[upper ? 'upper' : 'lower'],
      A = T.A * scale,
      B = T.B * scale,
      pt = t => [A * Math.sin(t), -B * (1 - Math.cos(t))],
      out = [];
    let t = 0,
      s = 0;
    for (let i = 0; i < T.w.length; i++) {
      const w = T.w[i] * scale,
        target = s + w / 2;
      // walk the arch to the tooth's middle (arc length), then on to its far side
      let p = pt(t);
      while (s < target && t < PI / 2) {
        const q = pt(t + 0.002);
        s += Math.hypot(q[0] - p[0], q[1] - p[1]);
        t += 0.002;
        p = q;
      }
      const tan = [A * Math.cos(t), -B * Math.sin(t)],
        rot = Math.atan2(-tan[1], tan[0]), // the crown's face turns with the arch (a turn about y)
        h = T.h[i] * scale,
        d = T.d[i] * scale,
        nx = Math.sin(t) * B,
        nz = Math.cos(t) * A,
        nl = Math.hypot(nx, nz) || 1;
      out.push({
        x: +((p[0] - (nx / nl) * (d / 2)) * MM).toFixed(5),
        y: +(MOUTH.y + (T.edge + (upper ? h / 2 : -h / 2)) * MM).toFixed(5),
        z: +(hZ(T.front) + (p[1] - (nz / nl) * (d / 2)) * MM).toFixed(5),
        w: +(w * 0.94 * MM).toFixed(5),
        h: +(h * MM).toFixed(5),
        d: +(d * MM).toFixed(5),
        rot: +rot.toFixed(4),
      });
      while (s < target + w / 2 && t < PI / 2) {
        const q = pt(t + 0.002);
        s += Math.hypot(q[0] - p[0], q[1] - p[1]);
        t += 0.002;
        p = q;
      }
    }
    return out;
  }

  // ── the body (metres; feet on y = 0, facing +z), from the figure canons ───
  // Landmark heights as fractions of the stature: an adult is 7½ heads (the chin one head down, the nipples two, the
  // navel three, the crotch four — half the height; Loomis, and the ANSUR II means), a child of eight about six heads,
  // with short legs. Half widths and depths as fractions of the stature, [male, female] (ANSUR II, Gordon et al. 2014).
  const BODY = {
    adult: { neck: 0.835, shoulder: 0.818, chest: 0.72, waist: 0.615, hip: 0.52, crotch: 0.47, knee: 0.285, ankle: 0.039, elbow: 0.63, wrist: 0.485 },
    child: { neck: 0.815, shoulder: 0.795, chest: 0.69, waist: 0.6, hip: 0.52, crotch: 0.45, knee: 0.27, ankle: 0.04, elbow: 0.6, wrist: 0.47 },
    acromion: [0.112, 0.102], // biacromial breadth 400 / 340 mm: the shoulders
    chestW: [0.09, 0.083], chestD: [0.06, 0.056], // the ribcage
    waistW: [0.077, 0.066], waistD: [0.054, 0.05],
    hipW: [0.092, 0.104], hipD: [0.06, 0.066], // a woman's hips are wider than her shoulders
    neckR: [0.034, 0.03],
    upperArm: [0.024, 0.021], forearm: [0.02, 0.017], wristR: [0.0135, 0.0115],
    thigh: [0.047, 0.05], knee: [0.027, 0.026], calf: [0.029, 0.028], ankleR: [0.0125, 0.011],
    hand: 0.108, // a hand is 10.8 % of the stature (wrist crease to fingertip)
    foot: 0.152, // a foot 15.2 %
  };
  /** The sculpture of a body for a spec: { parts, min, max, neck, shY, garments: [{ name, kind, color, parts, min, max }] }. Pure. */
  function bodyParts(sp) {
    const H = sp.H,
      hh = sp.hh,
      f = sp.sex,
      kid = sp.child,
      B = kid ? BODY.child : BODY.adult,
      S = v => sexed(v, f) * H,
      g = (kid ? 0.92 : 1) * (0.9 + sp.build * 0.28), // girth
      gl = (kid ? 0.9 : 1) * (0.93 + sp.build * 0.2), // the limbs' girth
      bone = kid ? 0.93 : 1,
      skin = sp.skin,
      O = sp.outfit,
      y = k => +(k * H).toFixed(4),
      st = sp.stoop * 0.05,
      shY = y(B.shoulder),
      ac = S(BODY.acromion) * bone, // the shoulder joint's x
      ax = ac + 0.012 * H, // the elbow hangs a little out from the shoulder
      wx = ax + 0.004 * H,
      neckR = S(BODY.neckR) * (1 + sp.build * 0.12),
      legX = 0.05 * H * (f > 0.5 ? 1.04 : 1),
      P = (o, gr) => Object.assign(o, { color: skin, g: gr }),
      parts = [
        // the torso: the ribcage leaning back a little, the chest (a man's pectorals, a woman's breasts), the belly, the pelvis
        P({ s: 'ell', at: [0, y((B.chest + B.shoulder) / 2 - 0.02), -0.004 - st], r: [S(BODY.chestW) * g, 0.1 * H, S(BODY.chestD) * g], rot: [-0.06, 0, 0] }, 'torso'),
        P({ s: 'ell', at: [0, y(B.waist + 0.012), 0.004 - st * 0.5], r: [S(BODY.waistW) * g, 0.075 * H, S(BODY.waistD) * g * (1 + sp.build * 0.35)], k: 0.12 }, 'torso'),
        P({ s: 'ell', at: [0, y(B.hip + 0.012), -0.004], r: [S(BODY.hipW) * g * 0.93, 0.056 * H, S(BODY.hipD) * g], k: 0.08 }, 'pelvis'),
        P({ s: 'ell', at: [0.042 * H, y(B.hip - 0.012), -S(BODY.hipD) * g * 0.42], r: [0.046 * H * g, 0.05 * H, 0.042 * H * g], k: 0.05, mirror: true }, 'pelvis'), // the glutes
        P({ s: 'cap', at: [0, shY - 0.012 * H, -0.012 * H - st], to: [0, H - hh * 0.82, 0.004 - st * 2.2], r: [neckR * 1.06, neckR], k: 0.05 }, 'neck'),
        P({ s: 'cap', at: [0.016 * H, y(B.neck + 0.02), -0.024 * H - st], to: [ac * 0.88, shY + 0.003 * H, -0.01 * H - st], r: [0.02 * H, 0.016 * H], k: 0.05, mirror: true }, 'torso'), // the trapezius
        P({ s: 'cap', at: [0.014 * H, shY - 0.013 * H, 0.03 * H - st], to: [ac * 0.9, shY + 0.002 * H, 0.004 * H - st], r: [0.0058 * H, 0.0052 * H], k: 0.022, mirror: true }, 'torso'), // the clavicles
        P({ s: 'ell', at: [ac, shY - 0.02 * H, -0.004 * H - st], r: [0.022 * H * gl, 0.032 * H, 0.025 * H * gl], k: 0.05, mirror: true }, 'torso'), // the deltoids
      ];
    if (f > 0.5) parts.push(P({ s: 'ell', at: [0.044 * H, y(B.chest + 0.004), S(BODY.chestD) * g * 0.55 - st], r: [0.037 * H * g, 0.034 * H * g, 0.03 * H * g], k: 0.05, mirror: true, rot: [0.25, 0.25, 0] }, 'torso'));
    // arms (limb 0): they melt into the shoulder, never into the side, nor a hand into a thigh. Biceps, the elbow's point,
    // the forearm's muscles near the elbow, a tapering wrist; the hand hangs palm in: a palm, the fingers' mass, a thumb
    const eY = y(B.elbow), wY = y(B.wrist), hand = BODY.hand * H;
    parts.push(
      P({ s: 'cap', at: [ac + 0.003 * H, shY - 0.022 * H, -0.006 * H - st], to: [ax, eY, -0.014 * H - st * 0.5], r: [S(BODY.upperArm) * gl, S(BODY.upperArm) * gl * 0.78], k: 0.03, mirror: true, limb: 0 }, 'armUp'),
      P({ s: 'ell', at: [(ac + ax) / 2 + 0.002 * H, (shY + eY) / 2 - 0.01 * H, 0.004 * H], r: [0.012 * H * gl, 0.04 * H, 0.013 * H * gl], k: 0.03, mirror: true, limb: 0 }, 'armUp'),
      P({ s: 'sph', at: [ax, eY, -0.017 * H], r: 0.016 * H * gl, k: 0.02, mirror: true, limb: 0 }, 'armLow'),
      P({ s: 'cap', at: [ax, eY, -0.012 * H], to: [wx, wY, 0.008 * H], r: [S(BODY.forearm) * gl, S(BODY.wristR) * gl], k: 0.025, mirror: true, limb: 0 }, 'armLow'),
      P({ s: 'ell', at: [ax + 0.001 * H, eY - 0.04 * H, -0.006 * H], r: [0.0165 * H * gl, 0.05 * H, 0.016 * H * gl], k: 0.03, mirror: true, limb: 0 }, 'armLow'),
      P({ s: 'ell', at: [wx, wY - hand * 0.24, 0.012 * H], r: [0.0105 * H, hand * 0.27, hand * 0.24], k: 0.015, mirror: true, limb: 0 }, 'hand'),
      P({ s: 'ell', at: [wx - 0.002 * H, wY - hand * 0.68, 0.011 * H], r: [0.0085 * H, hand * 0.33, hand * 0.2], k: 0.015, mirror: true, limb: 0, rot: [0.08, 0, 0] }, 'hand'),
      P({ s: 'cap', at: [wx - 0.004 * H, wY - hand * 0.12, 0.028 * H], to: [wx - 0.008 * H, wY - hand * 0.46, 0.036 * H], r: [0.0062 * H, 0.0048 * H], k: 0.012, mirror: true, limb: 0 }, 'hand'),
    );
    // legs (limb 1): the thigh into the hip, the knee's cap, the calf's swell behind the shin, the ankle, the foot and heel
    const kY = y(B.knee), aY = y(B.ankle), foot = BODY.foot * H;
    parts.push(
      P({ s: 'cap', at: [legX, y(B.crotch + 0.04), 0.002], to: [legX * 0.96, kY + 0.012 * H, 0.008 * H], r: [S(BODY.thigh) * g, S(BODY.knee) * 1.18 * gl], k: 0.05, mirror: true, limb: 1 }, 'thigh'),
      P({ s: 'sph', at: [legX * 0.96, kY, 0.012 * H], r: S(BODY.knee) * gl, k: 0.03, mirror: true, limb: 1 }, 'thigh'),
      P({ s: 'cap', at: [legX * 0.96, kY, 0.006 * H], to: [legX, aY + 0.012 * H, -0.004 * H], r: [S(BODY.knee) * 0.85 * gl, S(BODY.ankleR) * gl], k: 0.03, mirror: true, limb: 1 }, 'shin'),
      P({ s: 'ell', at: [legX * 0.98, kY - 0.075 * H, -0.012 * H], r: [S(BODY.calf) * 0.9 * gl, 0.08 * H, S(BODY.calf) * gl], k: 0.04, mirror: true, limb: 1 }, 'shin'),
      P({ s: 'ell', at: [legX * 1.04, 0.017 * H, foot * 0.25], r: [0.021 * H, 0.017 * H, foot * 0.5], k: 0.03, mirror: true, limb: 1, rot: [0, 0.08, 0] }, 'foot'),
      P({ s: 'sph', at: [legX, 0.021 * H, -0.016 * H], r: 0.02 * H, k: 0.03, mirror: true, limb: 1 }, 'foot'),
      { s: 'box', at: [0, -0.25, 0], r: [1, 0.25, 1], round: 0, cut: true, k: 0.01 }, // flat soles
    );
    const min = [-(wx + 0.06), -0.01, -0.22],
      max = [wx + 0.06, H - hh * 0.7, 0.26];
    return { parts, min, max, neck: [0, H - hh, 0.0 - st * 2.2], shY, garments: garmentParts(sp, parts, { H, shY, neckR, B, st, eY, wY, kY, aY, min, max }) };
  }
  /**
   * The clothes over a body: each garment is the body's own parts in the regions it covers, inflated by the cloth's
   * thickness, cut at the neckline, the cuffs and the hem. kind: cloth · knit · leather (realistic.js's materials). Pure.
   */
  function garmentParts(sp, body, L) {
    const O = sp.outfit,
      H = L.H,
      out = [],
      pick = (groups, t, k) =>
        body.filter(p => groups.includes(p.g)).map(p => {
          const q = Object.assign({}, p, { k: (p.k == null ? 0.06 : p.k) + (k || 0.01), color: undefined, g: undefined });
          q.r = p.s === 'sph' ? p.r + t : p.r.map(v => v + t);
          return q;
        }),
      cutY = (yy, below) => ({ s: 'box', at: [0, below ? yy - 2 : yy + 2, 0], r: [2, 2, 2], round: 0, cut: true, k: 0.006 }),
      cuff = (a, b, r) => ({ s: 'cap', at: a, to: b, r: [r, r], cut: true, k: 0.004, mirror: true }),
      neckCut = O.dress
        ? { s: 'ell', at: [0, L.shY - 0.004 * H, 0.04 * H], r: [0.058 * H, 0.04 * H, 0.05 * H], cut: true, k: 0.008 } // a scoop
        : { s: 'cap', at: [0, L.shY - 0.03 * H, -0.012 * H - L.st], to: [0, H, 0.004 - L.st * 2.2], r: [L.neckR + 0.006, L.neckR + 0.006], cut: true, k: 0.006 }, // a crew neck
      sleeve = (t, long) => {
        // the sleeve's opening: a cut across the arm, short at mid upper arm, long at the wrist
        const arm = body.find(p => p.g === 'armUp' && p.s === 'cap'),
          fore = body.find(p => p.g === 'armLow' && p.s === 'cap'),
          end = long ? fore.to : arm.to.map((v, i) => lerp(arm.at[i], v, 0.55)),
          dir = long ? fore.to.map((v, i) => v - fore.at[i]) : arm.to.map((v, i) => v - arm.at[i]),
          dl = Math.hypot(...dir),
          u = dir.map(v => v / dl);
        return cuff(end, end.map((v, i) => v + u[i] * 0.3), (long ? fore.r[1] : arm.r[0]) + t + 0.01);
      },
      g = (name, kind, color, parts, lo, hi) => out.push({ name, kind, color, parts, min: [L.min[0], lo, -0.24], max: [L.max[0], hi, 0.26] });
    if (O.dress) {
      const t = 0.007,
        parts = pick(['torso', 'pelvis', 'armUp'], t);
      parts.push(
        { s: 'cap', at: [0, L.B.waist * H, 0], to: [0, L.kY + 0.03 * H, 0.01], r: [sexed(BODY.waistW, sp.sex) * H * 1.08, 0.135 * H], k: 0.06 }, // an A-line skirt
        neckCut,
        sleeve(t, false),
        cutY(L.kY + 0.035 * H, true),
      );
      g('dress', 'cloth', O.top, parts, L.kY, L.shY + 0.05 * H);
    } else {
      const t = O.coat ? 0.02 : O.sleeves === 'short' ? 0.006 : 0.009,
        long = O.sleeves !== 'short',
        parts = pick(['torso', 'pelvis', 'armUp'].concat(long ? ['armLow'] : []), t, O.coat ? 0.02 : 0.01),
        hem = O.coat ? L.B.crotch * H - 0.13 * H : L.B.hip * H + 0.012 * H;
      if (O.coat) parts.push({ s: 'cap', at: [0, L.B.waist * H, 0], to: [0, hem + 0.02, 0.0], r: [sexed(BODY.waistW, sp.sex) * H * 1.15, sexed(BODY.hipW, sp.sex) * H * 1.25], k: 0.08 });
      if (O.coat || /^#[ef]/i.test(O.top)) parts.push({ s: 'cap', at: [0, L.shY - 0.014 * H, -0.012 * H - L.st], to: [0, L.shY + 0.024 * H, -0.004 * H - L.st], r: [L.neckR + 0.012, L.neckR + 0.009], k: 0.012 }); // a collar
      parts.push(neckCut, sleeve(t, long), cutY(hem, true));
      if (O.coat || /^#[ef]/i.test(O.top)) parts.push(cutY(L.shY + 0.022 * H, false));
      g('top', O.coat ? 'cloth' : O.sleeves === 'short' ? 'cloth' : 'knit', O.top, parts, hem - 0.02, L.shY + 0.06 * H);
      // trousers: from the waistband over the hips and down both legs to the ankle
      const tb = 0.008,
        pants = pick(['pelvis', 'thigh', 'shin'], tb);
      pants.push({ s: 'ell', at: [0, L.B.waist * H - 0.01 * H, 0.004], r: [sexed(BODY.waistW, sp.sex) * H * 1.02 + tb, 0.04 * H, sexed(BODY.waistD, sp.sex) * H + tb], k: 0.06 }, cutY(L.B.waist * H + 0.004 * H, false), cutY(L.aY + 0.02 * H, true));
      g('bottom', 'cloth', O.bottom, pants, L.aY, L.B.waist * H + 0.03);
    }
    const shoes = pick(['foot'], 0.008, 0.01);
    shoes.push(cutY(L.aY + 0.005 * H, false));
    g('shoes', 'leather', O.shoes, shoes, -0.01, L.aY + 0.04 * H);
    return out;
  }

  // ── the facial rig: pure weights ────────────────────────────────────────
  const RIG = ['jawOpen', 'mouthClose', 'mouthWide', 'mouthRound', 'mouthFV', 'mouthTeeth', 'smile', 'browUp', 'browDown', 'squint', 'blinkL', 'blinkR', 'browRaise'];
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
  // ── the complexion: a person's own skin and the face's small irregularities ───────────────────────────
  /**
   * What makes a face one person's and not a mannequin's, drawn from the person's seed (pure): how red the nose, the cheeks
   * and the ears run (blood under thin skin), how dark under the eyes, a man's beard shadow, a few moles, and the face's
   * asymmetry — the nose a little off the midline and wider or narrower, one mouth corner and one brow higher, the jaw
   * a touch to one side, one ear lower. `o.complexion` overrides any of it ({ nose, cheeks, ears, undereye, beard, moles,
   * asymmetry }, each 0…1; `moles` a count 0…6) or turns it off (`false`: the asset's face as it is). Amounts are the
   * tint's strength (0…1) and millimetres. → { on, nose, cheeks, ears, undereye, beard, moles, asym: { nose, width,
   * mouth, jaw, brow: [l, r], ear }, scale }
   */
  function complexionOf(sp, o, seed) {
    const c = o && o.complexion,
      off = c === false,
      over = c && typeof c === 'object' ? c : {},
      h = k => hash(seed + 401, k),
      pick = (k, lo, hi) => lerp(lo, hi, h(k)),
      sgn = k => (h(k) < 0.5 ? -1 : 1),
      dark = clamp((lum(TONES.porcelain) - lum(sp.skin)) / (lum(TONES.porcelain) - lum(TONES.deep))), // redness shows less on dark skin
      adultMan = !sp.child && sp.sex < 0.5,
      num = (v, d) => (typeof v === 'number' && isFinite(v) ? v : d),
      A = clamp(num(over.asymmetry, 0.45)) / 0.45, // 0.45: the asset's own + this ≈ CharMorph's Generic_Asymmetry 0.4–0.5
      shape = shapeOf(o && o.shape);
    if (off) return { on: false, nose: 0, cheeks: 0, ears: 0, undereye: 0, beard: 0, moles: 0, asym: null, scale: 0, shape };
    const flush = 1 - 0.6 * dark,
      beardBase = adultMan ? (sp.beard > 0 ? 0.75 : 0.5) * (sp.age > 60 ? 0.55 : 1) : 0;
    return {
      on: true,
      nose: clamp(num(over.nose, pick(1, 0.3, 0.75) * flush)),
      cheeks: clamp(num(over.cheeks, pick(2, 0.25, 0.7) * flush * (sp.child ? 1.2 : 1))),
      ears: clamp(num(over.ears, pick(3, 0.35, 0.8) * flush)),
      undereye: clamp(num(over.undereye, pick(4, 0.25, 0.6) * (sp.child ? 0.4 : 1) * (sp.age > 55 ? 1.35 : 1))),
      beard: clamp(num(over.beard, beardBase * pick(5, 0.7, 1.15))),
      moles: Math.max(0, Math.min(6, Math.round(num(over.moles, sp.child ? (h(6) < 0.4 ? 1 : 0) : Math.floor(h(6) * 3.4))))),
      asym: {
        nose: +(A * sgn(7) * pick(8, 0.7, 1.5)).toFixed(3), // mm off the midline at the tip
        width: +(A * pick(9, -0.06, 0.07)).toFixed(4), // the nose's width, a share
        mouth: +(A * sgn(10) * pick(11, 0.5, 1.1)).toFixed(3), // mm: one corner up
        jaw: +(A * sgn(12) * pick(13, 0.6, 1.5)).toFixed(3), // mm: the chin to one side
        brow: [+(A * pick(14, -1.2, 1.2)).toFixed(3), +(A * pick(15, -1.2, 1.2)).toFixed(3)], // mm up: left, right
        ear: +(A * sgn(16) * pick(17, 1, 2.6)).toFixed(3), // mm: one ear higher
      },
      scale: A,
      shape,
      seed,
    };
  }
  // ── the face's shape (stage 24): a likeness's proportions on the Vitruvian head ───────────────────────────
  // options.shape: { width, jaw, nose, length }, each −1…1 — a step of 1 is a face 7 % wider at the cheekbones, a jaw 10 %
  // wider at its angles, a nose whose base sits 3.5 mm lower, a chin 6 mm lower (tools/likeness.py measures them from a
  // photo against the anthropometric means CANON is built on). The eyes stay where the asset has them.
  const SHAPE_KEYS = ['width', 'jaw', 'nose', 'length'];
  /** options.shape → { width, jaw, nose, length } (each −1…1) or null when it moves nothing. Pure. */
  function shapeOf(v) {
    if (!v || typeof v !== 'object') return null;
    const out = {};
    let any = false;
    for (const k of SHAPE_KEYS) {
      out[k] = typeof v[k] === 'number' && isFinite(v[k]) ? +clamp(v[k], -1, 1).toFixed(3) : 0;
      any = any || out[k] !== 0;
    }
    return any ? out : null;
  }
  /**
   * The likeness a video carries (build.py embeds `//@likeness <file> consent=yes` as window.__LIKENESS__: { file,
   * digest, options }) — null without one.
   */
  const likeness = () => {
    const w = typeof window !== 'undefined' ? window : globalThis;
    return (w && w.__LIKENESS__) || null;
  };
  /**
   * A person's options with the likeness under them (stage 24): `likeness: true` (or the file's name) takes the measured
   * tone, eyes, hair and shape; whatever the options write wins — a hair style keeps the measured colour, a shape key
   * the others. Without `likeness` (or a likeness on the page) the options as they are. Pure.
   */
  function withLikeness(o, L) {
    if (!o || !o.likeness || !L || !L.options) return o;
    const m = L.options,
      out = Object.assign({}, m, o);
    if (m.hair) out.hair = o.hair == null ? Object.assign({}, m.hair) : typeof o.hair === 'string' ? { style: o.hair, color: m.hair.color } : Object.assign({}, m.hair, o.hair);
    if (out.hair && out.hair.color == null) delete out.hair.color;
    if (m.shape) out.shape = Object.assign({}, m.shape, o.shape || {});
    return out;
  }
  /**
   * The complexion on a face, as fields over its rest points: the eye frame (`mid`, the eyes' midpoint; `io`, their
   * distance; the face toward +z, the person's left toward +x, metres) and a point's place in it (x, y, z in eyes'
   * distances, `ear` its share on the ear bones) → { tint: [r, g, b] multipliers, move: [dx, dy, dz] metres }. Pure.
   */
  function complexionAt(C, x, y, z, ear) {
    const G = (a, b) => Math.exp(-(a * a + b * b)),
      front = sm(-0.9, -0.2, z),
      ax = Math.abs(x);
    let r = 1, g = 1, b = 1, dx = 0, dy = 0, dz = 0; // prettier-ignore
    if (!C || !C.on) return C && C.shape ? { tint: [r, g, b], move: shapeMove(C.shape, x, y, z) } : { tint: [r, g, b], move: [dx, dy, dz] };
    // blood: the nose (its tip and wings), the cheeks' apples, the ears; red keeps, green and blue fall
    const red = C.nose * G(x / 0.2, (y + 0.6) / 0.24) * sm(-0.2, 0.15, z) + C.cheeks * G((ax - 0.6) / 0.3, (y + 0.55) / 0.26) * front + C.ears * ear;
    g *= 1 - 0.2 * red;
    b *= 1 - 0.16 * red;
    // under the eyes: a darker, cooler crescent (thin skin over the orbit's vessels)
    const ue = C.undereye * G((ax - 0.48) / 0.26, (y + 0.3) / 0.12) * front;
    r *= 1 - 0.3 * ue;
    g *= 1 - 0.32 * ue;
    b *= 1 - 0.22 * ue;
    // a man's beard shadow: the jaw, the chin, the upper lip and the lower cheeks, not the lips, fading at the neck
    if (C.beard) {
      const top = -0.86 + 0.26 * sm(0.25, 0.85, ax),
        lips = G(x / 0.42, (y + 1.12) / 0.15),
        bd = C.beard * sm(top, top - 0.12, y) * sm(-2.45, -2.0, y) * sm(1.05, 0.8, ax) * sm(-1.0, -0.5, z) * (1 - lips);
      r *= 1 - 0.2 * bd;
      g *= 1 - 0.17 * bd;
      b *= 1 - 0.1 * bd;
    }
    // the shape: millimetres, as metres
    const a = C.asym;
    if (a) {
      const mm = 0.001,
        nose = G(x / 0.3, (y + 0.55) / 0.34) * sm(-0.35, 0.2, z);
      dx += (a.nose * nose + x * 64 * a.width * G(x / 0.36, (y + 0.62) / 0.24) * sm(-0.3, 0.1, z)) * mm;
      const side = Math.sign(a.mouth) || 1;
      dy += Math.abs(a.mouth) * G((x - side * 0.38) / 0.16, (y + 1.12) / 0.13) * front * mm;
      dx += a.jaw * sm(-1.2, -1.6, y) * sm(-2.6, -2.1, y) * G(x / 1.3, 0) * mm;
      const bl = G((x - 0.5) / 0.33, (y - 0.38) / 0.17),
        br = G((x + 0.5) / 0.33, (y - 0.38) / 0.17);
      dy += (a.brow[0] * bl + a.brow[1] * br) * sm(0.14, 0.3, y) * front * mm;
      dy += a.ear * ear * (x > 0 ? 1 : 0) * mm;
    }
    if (C.shape) {
      const m = shapeMove(C.shape, x, y, z);
      dx += m[0];
      dy += m[1];
      dz += m[2];
    }
    return { tint: [r, g, b], move: [dx, dy, dz] };
  }
  /**
   * The face's shape (options.shape) as a move of a head point, in complexionAt's eye-distance units → [dx, dy, dz] in
   * eye distances × IO_M metres (the asset's eyes are ≈ 64 mm apart). The face only (the back of the head stays): the
   * cheekbones' width, the jaw's angles, the nose's lower half and the chin. Pure.
   */
  const IO_M = 0.064;
  function shapeMove(sh, x, y, z) {
    const G = (a, b) => Math.exp(-(a * a + b * b)),
      front = sm(-1.6, -0.6, z);
    let dx = 0,
      dy = 0;
    dx += x * IO_M * 0.07 * sh.width * G(0, (y + 0.35) / 1.05) * front;
    dx += x * IO_M * 0.1 * sh.jaw * sm(-0.6, -1.0, y) * sm(-2.5, -1.9, y) * front;
    dy -= 0.0035 * sh.nose * G(x / 0.35, (y + 0.68) / 0.28) * sm(-0.35, 0.2, z);
    dy -= 0.006 * sh.length * sm(-0.95, -1.75, y) * sm(-2.9, -2.2, y) * sm(-1.2, -0.4, z);
    return [dx, dy, 0];
  }
  /**
   * The ear by its shape, in the eye-distance units of complexionAt (x across, y up, z toward the lens, from the eyes'
   * midpoint): what stands out of the skull's side behind the cheek. The Vitruvian skin carries its ears on the head bone
   * (no vertex is weighted to the DEF-ear bones), so the bones cannot say where an ear is. 0…1, pure.
   */
  function earAt(x, y, z) {
    const s4 = v => v * v * v * v;
    return sm(1.06, 1.22, Math.abs(x)) * Math.exp(-(s4((y + 0.34) / 0.52) + s4((z + 1.42) / 0.32)));
  }
  /**
   * How thin the flesh is at a point of the head (the same eye-distance units as complexionAt; ear: the ear bones'
   * weight): 0 thick … 1 a thin edge light passes through — the ears, a nostril's wings and rim, the lips' red, a little
   * of the nose's tip. Pure: the skin's back-scatter (realistic.js R_THICK) is scaled by it.
   */
  function thicknessAt(x, y, z, ear) {
    const G = (a, b) => Math.exp(-(a * a + b * b)),
      ax = Math.abs(x),
      fwd = sm(-0.3, 0.15, z);
    const wings = 0.65 * G((ax - 0.22) / 0.1, (y + 0.68) / 0.1) * fwd,
      tip = 0.3 * G(x / 0.12, (y + 0.58) / 0.12) * sm(-0.1, 0.3, z),
      lips = 0.4 * G(x / 0.36, (y + 1.12) / 0.12) * fwd;
    return clamp(Math.min(1, ear) * 0.95 + wings + tip + lips);
  }
  // ── the eyes: where they look, how they jump, the pupils ──────────────────
  /**
   * Fixations: the eyes rest on a point for 0.25–2 s (a long hold now and then), then jump to the next in ≈ 45 ms — a
   * saccade. Intervals are drawn from a seeded skewed distribution, never a clock: a person's eyes do not tick.
   * Returns [[start, yaw, pitch], …] up to `until`, cached per seed (a pure function of the seed).
   */
  const FIX = new Map(),
    EYEQ = {};
  function fixations(seed, until) {
    let f = FIX.get(seed);
    if (!f) FIX.set(seed, (f = [[-1e9, 0, 0]]));
    let k = f.length;
    while (f[f.length - 1][0] < until + 3) {
      const last = f[f.length - 1][0] < -1e8 ? -0.4 - hash(seed + 11, 0) * 1.2 : f[f.length - 1][0],
        u = hash(seed + 13, k),
        d = 0.25 + 1.55 * Math.pow(u, 1.7) + (hash(seed + 17, k) < 0.14 ? 0.8 + hash(seed + 19, k) * 1.4 : 0),
        a = hash(seed + 23, k) * Math.PI * 2,
        r = 0.006 + 0.026 * Math.sqrt(hash(seed + 29, k)); // ≈ 0.3–1.8°: small jumps about the point of regard
      f.push([last + d, Math.cos(a) * r, Math.sin(a) * r * 0.75]);
      k++;
    }
    return f;
  }
  /** The fixation offset (yaw, pitch) at t: each saccade is a 45 ms move, eased. Pure. */
  function saccadeAt(t, seed) {
    const f = fixations(seed, t);
    let i = 1;
    while (i < f.length - 1 && f[i + 1][0] <= t) i++;
    if (f[i][0] > t) i = 0;
    const cur = f[i],
      prev = f[Math.max(0, i - 1)],
      k = Math.min(1, Math.max(0, (t - cur[0]) / 0.045)),
      e = k * k * (3 - 2 * k);
    return [prev[1] + (cur[1] - prev[1]) * e, prev[2] + (cur[2] - prev[2]) * e];
  }
  // ── the body's idle: a person standing still is never still, and never a metronome ────────────────────────
  /**
   * Weight shifts: a person stands on one leg, then the other, now and then on both — holds of 3.5–10 s (seeded, never a
   * clock), each change a 0.9–2 s transfer. Returns [[start, weight −1…1, transfer seconds], …] up to `until`, cached
   * per seed (a pure function of the seed). −1 / 1: the weight on the right / left leg.
   */
  const WEIGHTS = new Map();
  function weightPlan(seed, until) {
    let f = WEIGHTS.get(seed);
    if (!f) WEIGHTS.set(seed, (f = [[-2 - hash(seed + 61, 0) * 6, (hash(seed + 67, 0) < 0.5 ? -1 : 1) * (0.5 + 0.5 * hash(seed + 71, 0)), 1]]));
    let k = f.length;
    while (f[f.length - 1][0] < until + 1) {
      const prev = f[f.length - 1],
        d = 3.5 + 6.5 * Math.pow(hash(seed + 73, k), 1.3),
        both = hash(seed + 79, k) < 0.2,
        side = prev[1] > 0.15 ? -1 : prev[1] < -0.15 ? 1 : hash(seed + 83, k) < 0.5 ? -1 : 1,
        w = both ? (hash(seed + 89, k) - 0.5) * 0.3 : side * (0.45 + 0.55 * hash(seed + 97, k));
      f.push([prev[0] + d, w, 0.9 + 1.1 * hash(seed + 101, k)]);
      k++;
    }
    return f;
  }
  /** The weight at t (−1…1), eased through each transfer. Pure. */
  function weightAt(t, seed) {
    const f = weightPlan(seed, t);
    let i = 0;
    while (i < f.length - 1 && f[i + 1][0] <= t) i++;
    if (i === 0) return f[0][1];
    const cur = f[i],
      k = Math.min(1, Math.max(0, (t - cur[0]) / cur[2])),
      e = k * k * (3 - 2 * k);
    return f[i - 1][1] + (cur[1] - f[i - 1][1]) * e;
  }
  /**
   * The breath at t, 0 (out) … ≈ 1 (in): ≈ 15 a minute, the rate wandering ±30 % (a phase drift, so it is never one
   * period), the inhale quicker than the exhale with a rest after it, each breath its own depth; shallower while talking.
   */
  function breathAt(t, seed, talking) {
    const nz = R.noise,
      n = (x, s) => (nz ? nz.n1(x, seed + s) - 0.5 : 0),
      P = 3.7 + (seed % 7) * 0.12,
      ph = t / P + 0.9 * n(t * 0.05, 31) + 0.3 * n(t * 0.13, 37),
      c = Math.floor(ph),
      s = ph - c,
      depth = 0.75 + 0.5 * hash(seed + 41, c + 4096),
      v = s < 0.38 ? 0.5 - 0.5 * Math.cos((PI * s) / 0.38) : s < 0.9 ? 0.5 + 0.5 * Math.cos((PI * (s - 0.38)) / 0.52) : 0;
    return v * depth * (1 - 0.35 * (talking || 0));
  }
  /** A slow wander −1…1 that never repeats: two octaves of value noise at incommensurate rates. */
  const driftAt = (t, seed, k, rate = 1) => {
    const nz = R.noise;
    return nz ? (nz.n1(t * 0.21 * rate, seed + k) - 0.5) * 1.4 + (nz.n1(t * 0.57 * rate, seed + k + 5) - 0.5) * 0.6 : 0;
  };
  /** The relaxed hand: each knuckle's curl (radians) from the index to the little finger; the thumb folds a little. */
  const HAND_CURL = { thumb: [0.1, 0.16, 0.12], index: [0.16, 0.26, 0.18], middle: [0.2, 0.32, 0.22], ring: [0.25, 0.36, 0.25], pinky: [0.3, 0.4, 0.28] },
    HAND_CLOSE = { index: 0.07, ring: 0.06, pinky: 0.13 };
  /**
   * The body's idle at t, shared by every person (Vitruvian, MakeHuman, the sculpt and the stylized body): `br` the
   * breath centred (−1…1.5), `weight` the stance (−1…1) with a small sway on top, `shoulder` [l, r] and `arm` [l, r]
   * wanders, `elbow` [l, r], `wrist` [l, r] and `hand(side, f)`: the micro-motion of finger f's curl (radians, about the
   * relaxed curl). `live` (≥ 1) grows the wanders while talking; `inhale` (0…1, faceAt's) fills the chest before a
   * phrase. Pure.
   */
  function idleAt(t, seed, talking, inhale) {
    const b0 = breathAt(t, seed, talking),
      b = b0 + (1 - b0) * (inhale || 0), // the breath before a phrase (faceAt's inhale) fills the chest
      live = 1 + (talking || 0) * 0.8,
      flex = side => driftAt(t, seed, 140 + side * 3, 0.5) * 0.09 + driftAt(t, seed, 150 + side, 1.6) * 0.03 * live;
    return {
      breath: b,
      br: (b - 0.5) * 2,
      weight: weightAt(t, seed) + driftAt(t, seed, 190, 1.4) * 0.12,
      shoulder: [driftAt(t, seed, 200) * live, driftAt(t, seed, 210) * live],
      arm: [driftAt(t, seed, 230, 0.8), driftAt(t, seed, 240, 0.8)],
      elbow: [driftAt(t, seed, 250, 0.6), driftAt(t, seed, 260, 0.6)],
      wrist: [driftAt(t, seed, 270, 0.7), driftAt(t, seed, 280, 0.7)],
      hand: (side, f) => flex(side) + driftAt(t, seed, 300 + side * 11 + f, 1.3) * 0.05,
    };
  }
  // ── gestures and emotion (stage 14): the hands and the face act the say ─────────────────────────────────
  /**
   * A speaker's hands, after McNeill: a gesture rises before its stroke (`lead`), strokes on its word, holds, and goes
   * back to rest only when the next stroke on that hand is further than `unit` away (a gesture unit keeps the hands up
   * through a run of strokes). The kinds (GESTURE_POSE, each a target pose of the arm: `lift` the upper arm forward,
   * `bend` the elbow, `out` the arm from the side, `turn` the palm up, `open` the fingers, `point` the index alone,
   * `count` fingers held up): `beat` a small down stroke of the dominant hand on a stressed word, `point` the dominant
   * arm toward the lens (you, this, here, look), `count` the other hand up with one more finger for each list item,
   * `open` both palms up and out on a question, `spread` both hands open on an exclamation or an emphasised word, `wave`
   * a greeting. The plan is drawn from modules/kinetic.js's pose track (act) and the stressed words (the voice's own
   * peaks — kinetic.stressOf — or the long words of a phrase without audio), and seeded: the dominant hand (right in
   * 88 % of seeds), each stroke's size. Pure.
   */
  const GESTURE = { lead: 0.32, retract: 0.6, unit: 1.5, beatGap: 0.75, flick: 0.085, tail: 0.35 };
  const GESTURE_POSE = {
    beat: { lift: 0.32, bend: 0.85, out: 0.08, turn: 0.45, open: 0.55 },
    point: { lift: 1.12, bend: 0.2, out: 0.04, turn: -0.35, open: 0, point: 1 },
    count: { lift: 0.22, bend: 1.5, out: 0.1, turn: -0.55, open: 0 },
    open: { lift: 0.34, bend: 0.95, out: 0.32, turn: 1, open: 1 },
    spread: { lift: 0.34, bend: 0.85, out: 0.38, turn: 0.6, open: 1 },
    wave: { lift: 0.6, bend: 1.7, out: 0.35, turn: -0.5, open: 1 },
  };

  const GESTURE_KEYS = ['lift', 'bend', 'out', 'turn', 'open', 'point', 'count'];
  /** The act track's poses as gestures: [kind, hand ('dom' | 'off' | 'both'), fingers]. */
  const GESTURE_OF = { point: ['point', 'dom'], count1: ['count', 'off', 1], count2: ['count', 'off', 2], count3: ['count', 'off', 3], think: ['open', 'both'], wow: ['spread', 'both'], cheer: ['spread', 'both'], wave: ['wave', 'dom'] };
  const GESTURE_STOP = new Set('the a an and or but of to in on at for with by from as is are was were be been it its this that these those you your i we they he she his her our their my me us them not no so if then than there here what which who how why when where do does did have has had just very really can will would could should about into over'.split(' '));
  /**
   * A speaker's gesture plan → [{ kind, side: 0 (left) | 1 (right) | 2 (both), ts (the stroke), te (the end of its
   * hold), amp, n (fingers) }], sorted by ts. words [{ w, t0, t1 }] scene-local; o: { poses (act's track), stressed
   * (indices of stressed words, or null: the long words), seed }.
   */
  function gesturePlan(words, o = {}) {
    if (!Array.isArray(words) || !words.length) return [];
    const seed = o.seed || 1,
      dom = hash(seed, 1401) < 0.12 ? 0 : 1,
      side = h => (h === 'both' ? 2 : h === 'dom' ? dom : 1 - dom),
      out = [],
      track = Array.isArray(o.poses) ? o.poses : [],
      ends = words[words.length - 1].t1;
    track.forEach(([t, p], n) => {
      const g = GESTURE_OF[p];
      if (!g) return;
      const next = track[n + 1] ? track[n + 1][0] : Math.max(t + 1.2, ends);
      out.push({ kind: g[0], side: side(g[1]), ts: t + 0.25, te: Math.max(t + 0.7, next), amp: 0.85 + 0.3 * hash(seed + 7, n), n: g[2] || 0 });
    });
    // beats: the stressed words no other gesture covers, a beat-gap apart
    const W = words.map(w => ({ text: bare(w.w || w.text || ''), t0: w.t0, t1: w.t1 })),
      stressed = new Set([
        ...(Array.isArray(o.stressed) ? o.stressed : []),
        ...phrasesOf(words).flatMap(ph => {
              // without the voice's own peaks: the longest content word of each phrase (and a second in a long phrase)
              const idx = [];
              for (let i = ph.i; i < ph.i + ph.n; i++) if (W[i].text.length >= 5 && !GESTURE_STOP.has(W[i].text)) idx.push(i);
              idx.sort((a, b) => W[b].text.length - W[a].text.length || a - b);
              return idx.slice(0, ph.n >= 7 ? 2 : 1);
            }),
      ]);
    let last = -1e9;
    [...stressed].sort((a, b) => a - b).forEach(i => {
      const w = W[i];
      if (!w || w.t0 - last < GESTURE.beatGap) return;
      if (out.some(e => e.kind !== 'beat' && (e.side === dom || e.side === 2) && w.t0 > e.ts - GESTURE.lead - 0.15 && w.t0 < e.te + 0.1)) return; // the dominant hand is busy
      out.push({ kind: 'beat', side: dom, ts: w.t0, te: w.t1 + GESTURE.tail, amp: 0.7 + 0.45 * hash(seed + 11, i), n: 0 });
      last = w.t0;
    });
    return out.sort((a, b) => a.ts - b.ts);
  }
  /**
   * The arms at t from a gesture plan → [left, right], each { lift, bend, out, turn, open, point, count, flick, wave, w }
   * (w: how far the arm is out of rest, 0…1; flick: a beat's down stroke, 0…1; wave: the hand's swing −1…1). A side's
   * gestures cross-fade into one another inside a unit; the rest pose is all zeros. Pure.
   */
  function gestureAt(plan, t) {
    const arms = [0, 1].map(() => ({ lift: 0, bend: 0, out: 0, turn: 0, open: 0, point: 0, count: 0, flick: 0, wave: 0, w: 0, kind: null, fingers: { thumb: 1, index: 1, middle: 1, ring: 1, pinky: 1 } }));
    if (!plan || !plan.length) return arms;
    for (const s of [0, 1]) {
      const ev = plan.filter(e => e.side === s || e.side === 2),
        A = arms[s];
      let top = 0;
      ev.forEach((e, n) => {
        const nx = ev[n + 1],
          rise = sm(e.ts - GESTURE.lead, e.ts, t),
          bridged = nx && nx.ts - GESTURE.lead - e.te < GESTURE.unit,
          fall = bridged ? 1 - sm(nx.ts - GESTURE.lead, nx.ts, t) : 1 - sm(e.te, e.te + GESTURE.retract, t),
          k = rise * fall;
        if (k <= 0) return;
        const P = GESTURE_POSE[e.kind],
          a = Math.min(1.15, e.amp);
        for (const key of ['lift', 'bend', 'out']) A[key] += k * (P[key] || 0) * a;
        for (const key of ['turn', 'open', 'point']) A[key] += k * (P[key] || 0);
        A.count += k * e.n;
        A.w += k;
        const fs = fingerScale(e.kind, P, e.n);
        for (const f in A.fingers) A.fingers[f] += k * (fs[f] - 1);
        if (k > top) (top = k), (A.kind = e.kind);
        if (e.kind === 'beat') A.flick += k * a * Math.exp(-(((t - e.ts) / GESTURE.flick) ** 2));
        if (e.kind === 'wave') A.wave += k * Math.sin(2 * PI * 2.1 * (t - e.ts));
      });
      A.w = Math.min(1, A.w);
    }
    return arms;
  }
  /** Each finger's curl as a multiple of the relaxed curl (HAND_CURL) for a gesture: 0 straight, 1 relaxed, 2 a fist. */
  const FINGER_ORDER = ['index', 'middle', 'ring', 'pinky'];
  function fingerScale(kind, P, n) {
    if (kind === 'point') return { thumb: 1.6, index: 0.05, middle: 2, ring: 2.1, pinky: 2.2 };
    if (kind === 'count') {
      const out = { thumb: 1.7 };
      FINGER_ORDER.forEach((f, j) => (out[f] = j < n ? 0.05 : 2.1));
      return out;
    }
    const o = 1 - 0.85 * (P.open || 0);
    return { thumb: o, index: o, middle: o, ring: o, pinky: o };
  }
  /**
   * A gesture's arm (gestureAt) as directions in the body's frame (x the arm's side, y up, z toward the lens): the upper
   * arm swung forward by `lift` and out by `out`, the forearm carried with it and bent at the elbow toward the front by
   * `bend` (less a beat's flick), opened outward with the arm; `hinge` the elbow's axis and `side` the wrist's wave axis.
   * up0, fore0: the rest directions. At rest (all zero) it gives them back exactly. Pure. → { up, fore, hinge, side }
   */
  const ARM = { lift: 1.05, out: 0.55, bend: 1.3, turn: 1.4, flick: 0.32, wave: 0.38, shrug: 0.05, spread: 0.7 };
  function armDirs(g, sx, up0, fore0) {
    const a = ARM.lift * g.lift,
      b = ARM.out * g.out,
      c = ARM.bend * g.bend - ARM.flick * g.flick,
      rx = (v, t) => [v[0], v[1] * Math.cos(t) + v[2] * Math.sin(t), -v[1] * Math.sin(t) + v[2] * Math.cos(t)],
      rz = (v, t) => [v[0] * Math.cos(t) - v[1] * Math.sin(t), v[0] * Math.sin(t) + v[1] * Math.cos(t), v[2]],
      ry = (v, t) => [v[0] * Math.cos(t) + v[2] * Math.sin(t), v[1], -v[0] * Math.sin(t) + v[2] * Math.cos(t)],
      nrm = v => {
        const l = Math.hypot(v[0], v[1], v[2]) || 1;
        return [v[0] / l, v[1] / l, v[2] / l];
      },
      cross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]],
      up = rz(rx(up0, a), sx * b),
      f1 = rz(rx(fore0, a), sx * b);
    if (!c && !b) return { up, fore: f1, hinge: nrm(cross(f1, [0, 0, 1])), side: nrm(cross(f1, cross(f1, [0, 0, 1]))) };
    const fl = nrm(f1),
      d = fl[2],
      P = nrm([-fl[0] * d, -fl[1] * d, 1 - fl[2] * d]), // the front, square to the forearm
      k = nrm(cross(fl, P)),
      kv = cross(k, fl),
      bent = [0, 1, 2].map(j => fl[j] * Math.cos(c) + kv[j] * Math.sin(c)),
      fore = ry(bent, sx * b * ARM.spread);
    return { up, fore, hinge: k, side: nrm(cross(fore, k)) };
  }
  /**
   * The arms of a skinned body, aimed (stage 14). sides: [{ upper, fore, sx, bindUp, bindFore, restUp, restFore }]
   * (bone names, the bind pose's directions and the rest pose's, Vector3s). Sets the rest fixes in `fix` — the rotation
   * that turns each bone's bind direction into its rest one, less what the parent's already turned — exactly as the
   * bodies always did; aim(i, g) sets them for a gesture's directions (armDirs) and returns the hand's own turn (palm
   * up, the flick, the wave), a quaternion in the bind frame, or null at rest.
   */
  function armRig(T3, fix, sides) {
    const fixes = (S, up, fore) => {
      const qa = new T3.Quaternion().setFromUnitVectors(S.bindUp, up),
        foreNow = S.bindFore.clone().applyQuaternion(qa),
        qf = new T3.Quaternion().setFromUnitVectors(foreNow, fore);
      return { qa, qf, fore: qa.clone().invert().multiply(qf).multiply(qa) };
    };
    for (const S of sides) {
      S.rest = fixes(S, S.restUp, S.restFore);
      fix.set(S.upper, S.rest.qa);
      fix.set(S.fore, S.rest.fore);
    }
    const V = a => new T3.Vector3(a[0], a[1], a[2]).normalize();
    return {
      sides,
      aim(i, g) {
        const S = sides[i];
        if (!g || !(g.w > 0)) {
          fix.set(S.upper, S.rest.qa);
          fix.set(S.fore, S.rest.fore);
          return null;
        }
        const d = armDirs(g, S.sx, S.restUp.toArray(), S.restFore.toArray()),
          f = fixes(S, V(d.up), V(d.fore));
        fix.set(S.upper, f.qa);
        fix.set(S.fore, f.fore);
        const Di = f.qf.clone().multiply(f.qa).invert(),
          axis = a => V(a).applyQuaternion(Di);
        return new T3.Quaternion()
          .setFromAxisAngle(axis(d.side), ARM.wave * g.wave)
          .multiply(new T3.Quaternion().setFromAxisAngle(axis(d.hinge), ARM.flick * 0.7 * g.flick))
          .multiply(new T3.Quaternion().setFromAxisAngle(axis(d.fore), -S.sx * ARM.turn * g.turn));
      },
    };
  }
  /**
   * Emotion from the text: a word in EMOTION's lexicon colours the face around it — `grimace` (cringe, awful, gross…:
   * the brows down, the eyes narrowed, the mouth stretched, the head away a little), `doubt` (strange, weird, odd…: one
   * brow up, a tilt), `warm` (love, friend, home, thank…: a soft smile and smiling eyes over the whole sentence). The
   * face's channels add to the act's and the drift's; the voice's mouth channels still win. Pure.
   */
  const EMOTION = {
    grimace: { span: 'word', hold: 0.9, face: { browDown: 0.5, squint: 0.55, mouthWide: 0.45, _tilt: 0.05, _turn: 0.05 }, words: 'cringe cringes cringing cringy cringeworthy awful gross ugh yuck hate hates embarrassing embarrassed painful terrible horrible wince winces eww yikes disgusting hurts ouch'.split(' ') },
    doubt: { span: 'word', hold: 1.1, face: { browRaise: 0.85, squint: 0.15, _tilt: -0.05 }, words: 'strange weird weirdly odd oddly funny curious suspicious surprising surprisingly actually wait huh mysterious bizarre unexpected unexpectedly'.split(' ') },
    warm: { span: 'sentence', hold: 0.4, face: { smile: 0.4, squint: 0.12, browUp: 0.08 }, words: 'love loves loved warm warmth friend friends home thank thanks kind kindness beautiful smile happy together gentle sweet glad enjoy family hug cozy'.split(' ') },
  };
  /** The emotion plan of a say → [{ id, t0, t1, word }] scene-local, from words [{ w, t0, t1 }]. Pure. */
  function emotionPlan(words) {
    if (!Array.isArray(words) || !words.length) return [];
    const W = words.map(w => ({ raw: String(w.w || w.text || ''), text: bare(w.w || w.text || ''), t0: w.t0, t1: w.t1 })),
      sentenceOf = i => {
        let a = i,
          b = i;
        while (a > 0 && !/[.!?]["')\]*]*$/.test(W[a - 1].raw)) a--;
        while (b < W.length - 1 && !/[.!?]["')\]*]*$/.test(W[b].raw)) b++;
        return [W[a].t0, W[b].t1];
      },
      out = [];
    W.forEach((w, i) => {
      for (const id in EMOTION) {
        const E = EMOTION[id];
        if (!E.words.includes(w.text)) continue;
        const [a, b] = E.span === 'sentence' ? sentenceOf(i) : [w.t0, w.t1];
        if (out.some(o => o.id === id && o.t0 <= a && o.t1 >= b)) continue;
        out.push({ id, t0: a - 0.2, t1: b + E.hold, word: w.text });
      }
    });
    return out;
  }
  /** The face's channels from an emotion plan at t: { browDown, squint, …, _tilt, _turn }, each faded in and out over 0.25 s. */
  function emotionAt(plan, t) {
    const out = {};
    for (const e of plan || []) {
      const k = sm(e.t0, e.t0 + 0.25, t) * (1 - sm(e.t1 - 0.25, e.t1, t));
      if (k <= 0) continue;
      const F = EMOTION[e.id].face;
      for (const key in F) out[key] = Math.max(out[key] || 0, F[key] * k) + Math.min(0, F[key] * k);
    }
    return out;
  }
  /**
   * What a person acts from the scene's say (stage 14): the act track (modules/kinetic.js), the emotion plan and the
   * gesture plan. `act: 'auto'` turns all three on; `gestures` and `emotion` (each 'auto' or false) override it one by
   * one (`gestures: 'auto'` works without act, on any body with arms). → { poses, emotions, gestures }.
   */
  function actingOf(o, S, seed) {
    const words = S && S.words,
      auto = o.act === 'auto',
      on = k => (o[k] === false ? false : o[k] === 'auto' || auto),
      poses = auto && R.kinetic && words ? R.kinetic.act(words, Object.keys(EXPR)) : null;
    const listen = o.listen != null && o.listen !== false && words && words.length ? listenPlan(words, seed + 5) : null,
      flinch = Array.isArray(o.flinch) ? o.flinch.filter(x => typeof x === 'number') : null;
    if (o.listen != null && o.listen !== false) return { poses: null, emotions: null, gestures: null, listen, flinch }; // a listener acts nothing of the say
    if (!words || !words.length) return { poses, emotions: null, gestures: null, listen: null, flinch };
    let stressed = null;
    if (on('gestures') && R.kinetic && R.kinetic.stressOf) {
      const V = (typeof window !== 'undefined' ? window : globalThis).__VOICE__,
        st = R.kinetic.stressOf(words, V, (S && S.start) || 0);
      stressed = st.map((v, i) => (v ? i : -1)).filter(i => i >= 0);
    }
    return {
      poses,
      emotions: on('emotion') ? emotionPlan(words) : null,
      gestures: on('gestures') ? gesturePlan(words, { poses: poses || (R.kinetic ? R.kinetic.act(words, Object.keys(GESTURE_OF)) : null), stressed, seed }) : null,
      listen: null,
      flinch,
    };
  }
  // ── interaction (stage 15): a pair that look at each other, a listener who nods, a glance at the graphic, a flinch ──
  /**
   * A listener's backchannel from the speaker's words [{ w, t0, t1 }]: a nod at most phrase ends (a seeded 70 %, one in
   * four a double nod), and the speaker's emotions mirrored, softer — a smile with a warm line, the brows up with a doubt,
   * a small wince with a grimace. → { nods: [t], mirror: emotionPlan entries }. Pure.
   */
  const LISTEN = { share: 0.7, double: 0.25, delay: 0.12, nod: 0.09, mirror: { warm: { smile: 0.3, squint: 0.1 }, doubt: { browUp: 0.3, _tilt: -0.03 }, grimace: { browDown: 0.2, squint: 0.2 } } };
  function listenPlan(words, seed) {
    if (!Array.isArray(words) || !words.length) return { nods: [], mirror: [] };
    const nods = [];
    phrasesOf(words).forEach((p, n) => {
      if (hash(seed + 61, n) >= LISTEN.share) return;
      const t = p.t1 + LISTEN.delay + 0.15 * hash(seed + 67, n);
      nods.push(t);
      if (hash(seed + 71, n) < LISTEN.double) nods.push(t + 0.42);
    });
    return { nods, mirror: emotionPlan(words) };
  }
  /** A listener's face and head at t → { weights, nod } (radians, down positive), from listenPlan. Pure. */
  function listenAt(plan, t) {
    const w = {};
    let nod = 0;
    if (!plan) return { weights: w, nod };
    for (const n of plan.nods) {
      const d = t - n;
      if (d > -0.05 && d < 0.6) nod += LISTEN.nod * Math.sin(Math.PI * clamp(d / 0.55)) * (d < 0 ? 0 : 1);
    }
    for (const e of plan.mirror) {
      const k = sm(e.t0 + 0.25, e.t0 + 0.6, t) * (1 - sm(e.t1, e.t1 + 0.4, t)),
        M = LISTEN.mirror[e.id];
      if (k > 0 && M) for (const key in M) if (key[0] !== '_') w[key] = Math.max(w[key] || 0, M[key] * k);
    }
    return { weights: w, nod };
  }
  /**
   * A flinch at each time in `times` (a title that slams in, a slammed word): the eyes shut for a moment, the head pulls
   * back and the brows jump, over 0.35 s. → { weights, nod } (nod negative: back). Pure.
   */
  function flinchAt(times, t) {
    const w = {};
    let nod = 0;
    for (const f of times || []) {
      const d = t - f;
      if (d < -0.02 || d > 0.45) continue;
      const k = d < 0.06 ? sm(-0.02, 0.06, d) : 1 - sm(0.06, 0.45, d);
      w.blinkL = Math.max(w.blinkL || 0, k * 0.85);
      w.blinkR = Math.max(w.blinkR || 0, k * 0.85);
      w.browUp = Math.max(w.browUp || 0, k * 0.45);
      w.squint = Math.max(w.squint || 0, k * 0.3);
      nod = Math.min(nod, -0.07 * k);
    }
    return { weights: w, nod };
  }
  /**
   * Where a speaker glances when a graphic lands: a block's slot → a head-relative gaze [x, y] (x toward the frame's right
   * from the viewer, y up), held `hold` seconds from 0.15 s after the block's time, then back to what the eyes were doing.
   * blocks [{ t, slot }] → [{ t0, t1, dir }]. Pure.
   */
  const GLANCE = { hold: 0.85, lead: 0.15, dirs: { full: [0.15, -0.55], top: [0.1, 0.45], bottom: [0.05, -0.7], left: [-0.7, -0.2], right: [0.7, -0.2] } };
  function glancePlan(blocks) {
    const out = [];
    for (const b of blocks || []) {
      if (!(b.t >= 0)) continue;
      const t0 = b.t + GLANCE.lead;
      if (out.length && t0 < out[out.length - 1].t1 + 0.4) continue;
      out.push({ t0, t1: t0 + GLANCE.hold, dir: GLANCE.dirs[b.slot] || GLANCE.dirs.full });
    }
    return out;
  }
  /** A gaze track ([[t, gaze], …], sorted) with glances laid over it: each glance, then back to the gaze it interrupted. */
  function withGlances(track, glances) {
    if (!glances || !glances.length) return track;
    const at = t => {
      let v = track[0][1];
      for (const [k, g] of track) if (k <= t) v = g;
      return v;
    };
    let out = track.slice();
    for (const g of glances) {
      const back = at(g.t1);
      out = out.filter(([k]) => k < g.t0 || k > g.t1);
      out.push([g.t0, g.dir], [g.t1, back]);
    }
    return out.sort((a, b) => a[0] - b[0]);
  }
  // ── bodies in the set (stage 16): a walk across the floor, a seat, a lean, a thing held in the hand ────────────
  /**
   * A person's walk from one point of the floor to another, laid out as footfalls (pure): the step length follows the
   * height (0.36 H at the default 1.15 m/s; longer when faster), the feet land on a path of steps — a half step to start,
   * full strides, a closing step beside the other foot at the end — and every foot is planted where it lands until it
   * lifts again (a stance foot never slides: the ankle is a point of the floor). A step lifts the heel first (the foot
   * rolls over its ball), swings the foot through clear of the floor and lands it on the heel (it rolls flat); the hips
   * follow the feet on a trapezoid of speed (they start a step late and arrive just after the closing step). With a
   * `face` after the walk unlike the path's heading, two small steps turn the body there. o: { from: [x, z], to: [x, z],
   * at: seconds (scene-local, resolved), speed, face0, face1 (radians, rotation.y), track: [[xL, zL], [xR, zR]] the rest
   * ankles in the body frame (m) }. → { t0, end, D, dir, heading, l, T, feet: [moves, moves], falls: [t], … }
   */
  const WALK = { speed: 1.15, step: 0.36, swing: 0.8, rise: 0.3, strike: 0.15, lift: 0.07, narrow: 0.7, toe: -0.5, heel: 0.24, ball: 0.13, back: 0.05, ankle: 0.08, turn: 0.85 };
  const angDiff = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
  function walkPlan(o, H) {
    const sc = (H || 1.7) / 1.7,
      v = o.speed || WALK.speed,
      from = o.from,
      to = o.to,
      dx = to[0] - from[0],
      dz = to[1] - from[1],
      D = Math.hypot(dx, dz),
      head = D > 1e-6 ? Math.atan2(dx, dz) : o.face0 || 0,
      dir = [Math.sin(head), Math.cos(head)],
      face0 = o.face0 == null ? head : o.face0,
      face1 = o.face1 == null ? head : o.face1,
      l0 = WALK.step * (H || 1.7) * clamp(Math.sqrt(v / WALK.speed), 0.75, 1.3),
      n = Math.max(1, Math.round(D / l0 + 0.5)),
      l = D / (n - 0.5),
      T = Math.max(0.35, Math.min(0.8, l / v)),
      vv = l / T,
      t0 = o.at || 0,
      c0 = WALK.rise * T + 0.05,
      track = o.track || [[0.09 * sc, 0], [-0.09 * sc, 0]],
      lead = o.lead == null ? 1 : o.lead,
      // a foot's ankle in the world: `s` along the path from `from` (the body facing `yaw`), at its rest offset (narrowed in a stride)
      foot = (f, s, yaw, narrow, base = from) => {
        const [ox, oz] = track[f],
          x = ox * narrow,
          c = Math.cos(yaw),
          sn = Math.sin(yaw);
        return { x: base[0] + dir[0] * s + x * c + oz * sn, z: base[1] + dir[1] * s - x * sn + oz * c, yaw };
      },
      feet = [[], []],
      start = [foot(0, 0, face0, 1), foot(1, 0, face0, 1)],
      last = [start[0], start[1]],
      move = (f, b, ts, te, pT, pH, lift) => {
        feet[f].push({ a: last[f], b, ts, te, pT, pH, lift });
        last[f] = b;
      };
    if (D > 1e-6) {
      for (let i = 1; i <= n; i++) {
        const f = i % 2 ? lead : 1 - lead,
          ts = t0 + c0 + (i - 1) * T;
        move(f, foot(f, (i - 0.5) * l, head, WALK.narrow), ts, ts + WALK.swing * T, i === 1 ? WALK.toe * 0.6 : WALK.toe, WALK.heel, WALK.lift * sc);
      }
      const f = n % 2 ? 1 - lead : lead,
        ts = t0 + c0 + n * T;
      move(f, foot(f, D, head, 1), ts, ts + WALK.swing * T, WALK.toe, WALK.heel * 0.6, WALK.lift * sc * 0.8); // the closing step
    }
    const tA = t0 + c0 + 0.4 * T,
      r = T,
      tB = D > 1e-6 ? tA + r + D / vv : t0,
      turn = angDiff(head, face1),
      tT = D > 1e-6 ? t0 + c0 + (n + WALK.swing) * T + 0.1 * T : t0;
    let end = D > 1e-6 ? Math.max(tB, feet[0].concat(feet[1]).reduce((m, x) => Math.max(m, x.te), t0)) : t0;
    if (Math.abs(turn) > 0.15) {
      // two small steps turn the body to face where it was asked to, the foot on the turn's outside first
      const first = turn > 0 ? 1 : 0;
      [first, 1 - first].forEach((f, k) => move(f, foot(f, D, face1, 1), tT + 0.05 + k * 0.38, tT + 0.43 + k * 0.38, -0.2, 0.08, 0.035 * sc));
      end = Math.max(end, tT + WALK.turn);
    }
    const falls = feet
      .flatMap((ms, f) => ms.map(m => ({ t: m.te, f, kind: m.lift < 0.05 * sc ? 'shuffle' : 'step' })))
      .sort((a, b) => a.t - b.t);
    return { t0, end, D, from: from.slice(), to: to.slice(), dir, heading: head, face0, face1, turn, tT, l, T, v: vv, n, tA, tB, r, feet, start, falls, H: H || 1.7 };
  }
  /** How far along the path the hips are at t (m): a trapezoid of speed from tA to tB. Pure. */
  function walkDistance(P, t) {
    if (!(P.D > 1e-6) || t <= P.tA) return 0;
    if (t >= P.tB) return P.D;
    const u = t - P.tA,
      Tt = P.tB - P.tA,
      a = P.v / P.r;
    return u < P.r ? 0.5 * a * u * u : u > Tt - P.r ? P.D - 0.5 * a * (Tt - u) ** 2 : P.v * (u - P.r / 2);
  }
  const lerpAng = (a, b, k) => a + angDiff(a, b) * k;
  /**
   * The walk at t (pure): { pos: [x, z] the hips' point of the floor, heading (rotation.y), s, speed (m/s), moving (0…1),
   * feet: [{ x, z (the ankle over the floor), yaw, lift (the ankle above its rest height, m), pitch (radians, toe up +),
   * planted (flat on the floor, not moving), swing (0…1 while in the air, else −1) } ×2 ] }.
   */
  function walkAt(P, t) {
    const s = walkDistance(P, t),
      dt = 0.02,
      speed = (walkDistance(P, t + dt) - walkDistance(P, t - dt)) / (2 * dt),
      pos = [P.from[0] + P.dir[0] * s, P.from[1] + P.dir[1] * s];
    // the heading: the path's while walking (eased in from face0 over the first step), face1 after the turn steps
    let heading = lerpAng(P.face0, P.heading, sm(P.t0, P.t0 + 0.3 + P.T, t));
    if (Math.abs(P.turn) > 0.15) heading = lerpAng(heading, P.face1, sm(P.tT, P.tT + WALK.turn, t));
    else heading = lerpAng(heading, P.face1, sm(P.tB - 0.2, P.tB + 0.3, t));
    const feet = [0, 1].map(f => {
      const ms = P.feet[f];
      let at = P.start[f],
        done = null,
        next = null;
      for (const m of ms) {
        if (t >= m.te) (at = m.b), (done = m);
        else {
          next = m;
          break;
        }
      }
      const H = P.H / 1.7,
        ball = WALK.ball * H,
        hb = WALK.back * H,
        ah = WALK.ankle * H,
        // the ankle's offset (forward, up) when the foot pitches by p about its ball (p < 0, the heel up) or its heel (p > 0)
        rock = p => (p < 0 ? [ball - ball * Math.cos(p) - ah * Math.sin(p), -ball * Math.sin(p) + ah * Math.cos(p) - ah] : [-hb + hb * Math.cos(p) - ah * Math.sin(p), hb * Math.sin(p) + ah * Math.cos(p) - ah]),
        place = (q, p, yaw) => {
          const [fw, up] = rock(p);
          return { x: q.x + Math.sin(yaw) * fw, z: q.z + Math.cos(yaw) * fw, yaw, lift: up, pitch: p };
        };
      if (next && t >= next.ts) {
        const u = clamp((t - next.ts) / (next.te - next.ts)),
          e = u * u * (3 - 2 * u),
          A = place(next.a, next.pT, next.a.yaw),
          B = place(next.b, next.pH, next.b.yaw),
          yaw = lerpAng(next.a.yaw, next.b.yaw, e);
        return { x: lerp(A.x, B.x, e), z: lerp(A.z, B.z, e), yaw, lift: lerp(A.lift, B.lift, u) + next.lift * Math.sin(PI * u), pitch: lerp(next.pT, next.pH, sm(0, 1, u)), planted: false, swing: u };
      }
      if (next && t >= next.ts - WALK.rise * P.T) {
        const k = sm(next.ts - WALK.rise * P.T, next.ts, t);
        return Object.assign(place(at, next.pT * k, at.yaw), { planted: false, swing: -1 });
      }
      if (done && t < done.te + WALK.strike * P.T) {
        const k = 1 - sm(done.te, done.te + WALK.strike * P.T, t);
        return Object.assign(place(at, done.pH * k, at.yaw), { planted: false, swing: -1 });
      }
      return { x: at.x, z: at.z, yaw: at.yaw, lift: 0, pitch: 0, planted: true, swing: -1 };
    });
    return { pos, heading, s, speed, moving: clamp(Math.abs(speed) / P.v), feet };
  }
  /**
   * The knee of a two-bone limb (pure): hip, ankle and pole as [x, y, z]; a, b the bones' lengths. The knee lies in the
   * plane of the three points, toward the pole; an ankle out of reach is met by the straight limb. → [x, y, z]
   */
  function limbIK(hip, ankle, a, b, pole) {
    const d0 = [ankle[0] - hip[0], ankle[1] - hip[1], ankle[2] - hip[2]],
      L = Math.hypot(d0[0], d0[1], d0[2]) || 1e-9,
      dir = d0.map(v => v / L),
      d = clamp(L, Math.abs(a - b) + 1e-6, a + b - 1e-6),
      x = (a * a - b * b + d * d) / (2 * d),
      h = Math.sqrt(Math.max(0, a * a - x * x)),
      pd = pole[0] * dir[0] + pole[1] * dir[1] + pole[2] * dir[2];
    let p = [pole[0] - dir[0] * pd, pole[1] - dir[1] * pd, pole[2] - dir[2] * pd];
    const pl = Math.hypot(p[0], p[1], p[2]);
    p = pl > 1e-9 ? p.map(v => v / pl) : [0, 0, 1];
    return [0, 1, 2].map(j => hip[j] + dir[j] * x + p[j] * h);
  }
  /**
   * The things a hand can hold (stage 16), each sized in metres and placed in the hand's own frame: `grip` the fingers'
   * curl as a multiple of the relaxed curl (0 straight, 1 relaxed, ≈ 2 a fist) — wrapped around the thing — `palm` how
   * far its centre stands off the palm (m), `along` how far toward the fingers from the palm's middle, `axis` which of the
   * hand's directions its long axis takes ('fingers': along them, 'across': from the little finger to the index, the
   * thumb's side up), and `carry` where the arm takes it (from the shoulder, in the body's frame: x toward the midline,
   * y up, z forward; `dir` the thing's long axis, `face` the palm's normal, both in the body frame).
   */
  const HOLD = {
    phone: { about: 'a smartphone, the screen to the face', size: [0.072, 0.15, 0.008], palm: 0.017, along: 0.026, axis: 'across', grip: { thumb: 0.7, index: 1.45, middle: 1.55, ring: 1.65, pinky: 1.75 }, carry: { at: [0.13, -0.24, 0.3], dir: [-0.12, 0.62, 0.78], face: [0.05, 0.78, -0.62] } },
    cup: { about: 'a paper cup of coffee with a lid, upright at the waist', size: [0.042, 0.12, 0.033], palm: 0.054, along: 0.0, axis: 'across', grip: { thumb: 1.25, index: 1.55, middle: 1.65, ring: 1.75, pinky: 1.85 }, carry: { at: [0.07, -0.36, 0.3], dir: [0, 1, 0], face: [-0.82, 0, -0.57] } },
    mic: { about: 'a handheld microphone, the grille at the mouth', size: [0.019, 0.2, 0.03], palm: 0.028, along: 0.0, axis: 'across', grip: { thumb: 1.55, index: 1.9, middle: 2.0, ring: 2.05, pinky: 2.1 }, carry: { mouth: [0, -0.085, 0.075], grille: 0.123, dir: [-0.1, 0.8, -0.59], face: [-0.85, 0.1, 0.3], pole: [0.35, -1, 0.15] } },
  };
  /** A held thing's mesh (HOLD), in metres about its grip: y its long axis, z out of the palm (a phone's screen side). */
  function propMesh(T3, mat, name) {
    const g = new T3.Group(),
      add = (geo, m, at, rot) => {
        const o = new T3.Mesh(geo, m);
        if (at) o.position.set(at[0], at[1], at[2]);
        if (rot) o.rotation.set(rot[0], rot[1], rot[2]);
        g.add(o);
        return o;
      },
      rounded = (w, h, d, r) => {
        const geo = new T3.BoxGeometry(w, h, d, 6, 10, 2),
          p = geo.attributes.position,
          v = new T3.Vector3(),
          c = new T3.Vector3();
        for (let i = 0; i < p.count; i++) {
          v.fromBufferAttribute(p, i);
          c.set(clamp(v.x, -w / 2 + r, w / 2 - r), clamp(v.y, -h / 2 + r, h / 2 - r), v.z);
          const dx = v.x - c.x,
            dy = v.y - c.y,
            l = Math.hypot(dx, dy);
          if (l > 1e-9) p.setXY(i, c.x + (dx / l) * Math.min(r, l), c.y + (dy / l) * Math.min(r, l));
        }
        geo.computeVertexNormals();
        return geo;
      };
    if (name === 'phone') {
      add(rounded(0.072, 0.15, 0.0078, 0.009), mat('metal', { color: '#2a2c30', roughness: 0.35 }));
      add(rounded(0.0705, 0.1485, 0.0005, 0.0085), mat('plastic', { color: '#0b0c0f', roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.04, emissive: '#2a3446', emissiveIntensity: 0.35 }), [0, 0, 0.0039]);
      add(rounded(0.03, 0.03, 0.002, 0.007), mat('plastic', { color: '#16171a', roughness: 0.2, clearcoat: 1 }), [-0.016, 0.052, -0.0045]); // the camera's bump on the back
    } else if (name === 'cup') {
      const paper = mat('matte', { color: '#f1ede4', roughness: 0.8 });
      add(new T3.CylinderGeometry(0.041, 0.031, 0.118, 36, 1, true), mat('matte', { color: '#f1ede4', roughness: 0.8, side: 2 }));
      add(new T3.CircleGeometry(0.031, 24), paper, [0, -0.059, 0], [Math.PI / 2, 0, 0]);
      add(new T3.CylinderGeometry(0.0395, 0.0355, 0.05, 36, 1, true), mat('matte', { color: '#9b6b43', roughness: 0.9 }), [0, -0.004, 0]).scale.setScalar(1.03); // the sleeve
      add(new T3.CylinderGeometry(0.0425, 0.0435, 0.011, 36), mat('plastic', { color: '#f4f4f2', roughness: 0.4 }), [0, 0.064, 0]); // the lid
      add(new T3.CylinderGeometry(0.03, 0.036, 0.008, 36), mat('plastic', { color: '#f4f4f2', roughness: 0.4 }), [0, 0.073, 0]);
    } else if (name === 'mic') {
      const body = mat('metal', { color: '#1d1e21', roughness: 0.45 });
      add(new T3.CylinderGeometry(0.0205, 0.0155, 0.17, 32), body, [0, 0.0, 0]);
      add(new T3.CylinderGeometry(0.024, 0.0205, 0.02, 32), mat('steel', { roughness: 0.25 }), [0, 0.095, 0]);
      add(new T3.SphereGeometry(0.029, 32, 20), mat('metal', { color: '#8d9096', roughness: 0.62 }), [0, 0.123, 0]); // the grille
    }
    return g;
  }
  /** How far a point (in a held thing's own frame, metres) is from its surface — < 0 inside: a phone's rounded slab, a
   * cup's and a microphone's tapered round body. Pure. */
  const HOLD_GAP = 0.009;
  function propGap(name, p) {
    const x = p.x != null ? p.x : p[0],
      y = p.y != null ? p.y : p[1],
      z = p.z != null ? p.z : p[2];
    if (name === 'phone') {
      const q = [Math.abs(x) - 0.036, Math.abs(y) - 0.075, Math.abs(z) - 0.0039],
        o = Math.hypot(Math.max(q[0], 0), Math.max(q[1], 0), Math.max(q[2], 0));
      return o + Math.min(Math.max(q[0], q[1], q[2]), 0);
    }
    const [r0, r1, hh] = name === 'cup' ? [0.031, 0.041, 0.059] : [0.0155, 0.0205, 0.085],
      r = r0 + ((r1 - r0) * (clamp(y, -hh, hh) + hh)) / (2 * hh),
      side = Math.hypot(x, z) - r,
      cap = Math.abs(y) - hh - (name === 'mic' && y > 0 ? 0.067 : 0);
    return cap > 0 ? Math.hypot(Math.max(side, 0), cap) : side;
  }
  const HANDS = { left: 0, right: 1 };
  /** A hold written in the options → { object, side (0 left, 1 right) } or null; `dom` the dominant hand (gestures keep it). */
  function holdOf(h, dom) {
    if (h == null || h === false) return null;
    const object = typeof h === 'string' ? h : h.object,
      side = typeof h === 'object' && h.hand != null ? HANDS[h.hand] : 1 - (dom == null ? 1 : dom);
    return HOLD[object] ? { object, side } : null;
  }
  /** A gesture plan for a person whose hand `side` holds something: that hand's strokes go to the other hand. Pure. */
  function freeHandPlan(plan, side) {
    if (!plan || side == null) return plan;
    return plan.map(e => (e.side === side || e.side === 2 ? Object.assign({}, e, { side: 1 - side }) : e));
  }
  /**
   * The seat and the lean of a set (the sets declare them: styles/_sets.js `seats`, `leans`) → where a person's hips go:
   * { x, z, y, back, front } (m) — `y` the seat's top (a soft cushion settles under the weight), `back` the backrest's
   * front (null for a stool), `front` the seat's front edge. `n` picks a place on a seat for two.
   */
  const SIT = { settle: 0.04, hip: 0.095, behind: 0.12, knee: 0.08, reach: 0.36 };
  function seatOf(setDef, n, kind = 'seats') {
    const list = (setDef && setDef[kind]) || [];
    return list.length ? list[Math.min(list.length - 1, Math.max(0, n | 0))] : null;
  }
  /** Where a sitting or leaning person goes (realistic.js places the subject there): the set's place `nth` (seats, leans)
   * or, with `seat` / `lean` a height in metres, right at `at` → { pose, at: [x, z], y, back, front, edge (m, from the
   * hips' point of the floor), turn (radians) }, or null when the set has no such place. */
  const LEAN = { off: 0.13, seat: 0.1, under: 0.05, feet: 0.36, tilt: 0.08, trunk: 0.04 }; // m · radians
  function placeOf(o, setDef, nth, at) {
    const own = o.pose === 'sit' ? o.seat : o.lean,
      p = at ? [at[0], at.length > 2 ? at[2] : at[1] || 0] : [0, 0];
    if (typeof own === 'number') return o.pose === 'sit' ? { pose: 'sit', at: p, y: own, back: null, front: 0.35, turn: 0 } : { pose: 'lean', at: p, y: own, edge: -LEAN.off, turn: 0 };
    const S = seatOf(setDef, nth, o.pose === 'sit' ? 'seats' : 'leans');
    if (!S) return null;
    if (o.pose === 'lean') return { pose: 'lean', at: [S.x, S.z + LEAN.off], y: S.y, edge: -LEAN.off, turn: S.turn || 0, about: S.about };
    // the hips against the backrest — on a deep seat no further back than lets the knees clear its front edge
    const z = S.back == null ? S.z : Math.max(S.back + SIT.behind, S.front - SIT.reach);
    return { pose: 'sit', at: [S.x, z], y: S.y - (S.soft ? SIT.settle : 0), back: S.back == null ? null : S.back - z, front: S.front - z, turn: S.turn || 0, about: S.about };
  }
  /**
   * Where each subject of a shot stands (pure; styles/realistic.js places them by it, and the soundscape walks the same
   * path): without `at`, side by side as far apart as their widths need, centred; a sitter or a leaner on the set's
   * places in turn (placeOf). subs: the shot's subjects ({ object, options, at, scale }); setDef: the set; isPerson(s).
   * → [{ place, at0: [x, y, z], k (the subject's scale) }]
   */
  function standsOf(subs, setDef, isPerson) {
    const defs = subs.map(s => REAL.subjects[s.object] || {}),
      tall = (d, s) => (d.sizeOf ? d.sizeOf(s.options || {}) : d.height || 1.6),
      widths = subs.map((s, j) => tall(defs[j], s) * (s.scale || 1) * (defs[j].scale || 1) * (defs[j].wide || 0.8)),
      gap = 0.12 * Math.max(...subs.map((s, j) => tall(defs[j], s) * (s.scale || 1) * (defs[j].scale || 1)), 0),
      span = widths.reduce((a, b) => a + b, 0) + gap * Math.max(0, widths.length - 1),
      lay = [],
      seated = { sit: 0, lean: 0 };
    widths.reduce((x, wd, i) => ((lay[i] = x + wd / 2), x + wd + gap), -span / 2);
    return subs.map((s, n) => {
      const o = (s.options && typeof s.options === 'object' && s.options) || {},
        place = (!isPerson || isPerson(s)) && (o.pose === 'sit' || o.pose === 'lean') ? placeOf(o, setDef, seated[o.pose]++, s.at) : null;
      return { place, at0: place ? [place.at[0], 0, place.at[1]] : s.at || [lay[n], 0, 0], k: (s.scale || 1) * (defs[n].scale || 1) };
    });
  }
  /** A walk written in the options → the walk's spec (walkPlan's o, its time resolved): `to` where the subject stands
   * (at), `from` 'left' | 'right' (`distance`, 3 m, off to that side) or [x, z], `at` a time or '@word', `speed` m/s,
   * `face` the facing after it in degrees (default: the subject's turn, 0 the lens) or 'path'. */
  function walkSpecOf(w, at0, s, S, scale) {
    if (w === true || typeof w === 'string') w = { from: w === true ? 'left' : w };
    const to = Array.isArray(w.to) ? [w.to[0], w.to[w.to.length > 2 ? 2 : 1]] : [at0[0], at0[at0.length > 2 ? 2 : 1] || 0],
      dist = w.distance || 3,
      from = Array.isArray(w.from) ? [w.from[0], w.from[w.from.length > 2 ? 2 : 1]] : [to[0] + (w.from === 'right' ? dist : -dist), to[1]],
      at = typeof w.at === 'string' ? (S && S.at ? S.at(w.at) : 0) : +w.at || 0,
      face1 = w.face === 'path' ? null : typeof w.face === 'number' ? (w.face * PI) / 180 : (((s && s.turn) || 0) * PI) / 180;
    return { from, to, at, speed: w.speed, face1, scale: scale || 1 };
  }
  // ── cloth (stage 6): a hung garment swings on the body under it, and a sleeve creases where its joint bends ─────
  /**
   * A skirt's hem as a damped spring hung from the hips: y'' + 2ζω y' + ω² y = −a(t), where a is the acceleration of the
   * hips under it (the stance of idleAt: the hips slide w · 0.016 m and the pelvis rolls w · 0.026 rad, which the hem
   * feels at `drop` metres below the waist) — solved as the convolution of the impulse response with the driver's past
   * (pure: no state, any frame alone). A spin (degrees a second, the subject's own) adds the cone of a turning skirt
   * (tan θ = ω² r / g, r ≈ 0.22 m) and a little air drag that trails the hem behind the turn. Returns
   * { x, flare, twist }: the hem's sideways offset from where the skinning puts it (m), its outward flare (m) and its
   * twist about the body's axis (radians), all in the body's own frame. `free` (0…1) is how loose the cloth is.
   */
  const CLOTH = { freq: 1.15, damping: 0.22, span: 2.6, dt: 1 / 40, drag: 0.06 };
  function clothAt(t, seed, o = {}) {
    const drop = o.drop == null ? 0.5 : o.drop,
      free = o.free == null ? 1 : o.free,
      hips = tt => weightAt(tt, seed) * (0.016 + 0.026 * drop),
      w = 2 * PI * CLOTH.freq,
      z = CLOTH.damping,
      wd = w * Math.sqrt(1 - z * z),
      dt = CLOTH.dt,
      n = Math.round(CLOTH.span / dt);
    let y = 0;
    for (let k = 1; k <= n; k++) {
      const tau = k * dt,
        tt = t - tau,
        a = (hips(tt + dt) - 2 * hips(tt) + hips(tt - dt)) / (dt * dt);
      y -= ((Math.exp(-z * w * tau) * Math.sin(wd * tau)) / wd) * a * dt;
    }
    const om = ((o.spin || 0) * PI) / 180;
    return {
      x: y * free,
      flare: Math.min(0.6, (om * om * 0.22) / 9.81) * drop * free,
      twist: -CLOTH.drag * om * free,
    };
  }
  /**
   * The creases a sleeve or a trouser leg gathers at a joint: how much (0…1) each of the joints shows them, from the
   * bend (radians off straight) — a garment always keeps a little (`rest`: an elbow's inner fold, the trousers broken
   * over the shoe), and folds up as the joint flexes. The joints: 1 2 the elbows (L R), 3 4 the knees, 5 6 the ankles.
   */
  const CREASE = { rest: [0.35, 0.35, 0.2, 0.2, 0.55, 0.55], full: [1.4, 1.4, 1.2, 1.2, 0.6, 0.6] };
  function creaseAt(bends) {
    return CREASE.rest.map((r, i) => clamp(r + (1 - r) * Math.max(0, (bends[i] || 0) - 0.08) / CREASE.full[i]));
  }
  /**
   * A skirt's three swing shapes, as relative morph targets: `sway` (1 m sideways at the hem), `flare` (1 m outward from
   * the body's axis) and `twist` (1 radian about it, linearised), each fading up from the waist (t: 0 the waistband,
   * 1 the hem). clothMorph(MS, n, t, dx, dz, toLocal) fills vertex n: dx, dz its offset from the axis in the world,
   * toLocal(wx, wz) a world displacement in the mesh's own frame. clothSet(mesh, c) applies clothAt's { x, flare, twist }.
   */
  const CLOTH_MORPHS = ['sway', 'flare', 'twist'];
  const clothMorphs = nv => CLOTH_MORPHS.map(() => new Float32Array(nv * 3));
  function clothMorph(MS, n, t, dx, dz, toLocal) {
    const r = Math.hypot(dx, dz) || 1,
      d = [
        toLocal(Math.pow(t, 1.6), 0),
        toLocal((dx / r) * Math.pow(t, 1.8), (dz / r) * Math.pow(t, 1.8)),
        toLocal(dz * Math.pow(t, 1.5), -dx * Math.pow(t, 1.5)),
      ];
    for (let k = 0; k < 3; k++) MS[k].set(d[k], n * 3);
  }
  function clothGeometry(T3, g, MS) {
    g.morphAttributes.position = MS.map((a, k) => {
      const b = new T3.BufferAttribute(a, 3);
      b.name = CLOTH_MORPHS[k];
      return b;
    });
    g.morphTargetsRelative = true;
  }
  function clothSet(mesh, c) {
    const inf = mesh && mesh.morphTargetInfluences,
      dict = mesh && mesh.morphTargetDictionary;
    if (!inf || !dict) return;
    inf[dict.sway] = c.x;
    inf[dict.flare] = c.flare;
    inf[dict.twist] = c.twist;
  }
  /**
   * Where a garment creases: a vec4 per vertex — the joint (0 none, 1–6 as in CREASE), the band (0…1: how near the joint,
   * heavier on its inner side: the inside of an elbow, the back of a knee, the front of a broken trouser leg), s (metres
   * along the limb from the joint) and θ (radians around the limb). The fragment shader folds the surface along s, its
   * rings bent by θ, by the joint's amount (creaseAt). `pts` the rest world points, `member(i, j)` → 0…1 how much of
   * vertex i the bones of joint j carry, joints [{ id, at, axis, fwd, width, inner }] (Vector3-likes as arrays).
   */
  function creaseVerts(pts, member, joints) {
    const out = new Float32Array(pts.length * 4),
      dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
      cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const J = joints.map(j => ({ ...j, side: cross(j.axis, j.fwd) }));
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      let best = 0;
      for (const j of J) {
        const m = member(i, j);
        if (m < 0.35) continue;
        const d = [p[0] - j.at[0], p[1] - j.at[1], p[2] - j.at[2]],
          sv = dot(d, j.axis);
        if (Math.abs(sv) > j.width * 2.6) continue;
        const r = [d[0] - j.axis[0] * sv, d[1] - j.axis[1] * sv, d[2] - j.axis[2] * sv],
          th = Math.atan2(dot(r, j.side), dot(r, j.fwd)),
          band = Math.exp(-((sv / j.width) ** 2)) * clamp((m - 0.35) / 0.4) * (0.4 + 0.6 * (0.5 + 0.5 * j.inner * Math.cos(th)));
        if (band > best) {
          best = band;
          out.set([j.id, band, sv, th], i * 4);
        }
      }
    }
    return out;
  }
  /**
   * A sleeve's rings fitted to an arm (stage 6), pure: `arm` and `shirt` are points in the arm's frame [s (along the
   * axis), u (forward), v (sideways)]. A set-in sleeve: it starts at the shoulder (sA, where the shirt's own sleeve
   * begins — its edge is the sleeve's seam) and wraps the T-shirt's sleeve 3 mm outside it down to that sleeve's hem
   * (sHem), then closes onto the arm over `blend` metres and runs to the wrist (s1). Each of n + 1 rings has M radii
   * (θ = 2πi / M from u toward v): the farthest point in each angular sector (gaps filled, smoothed) plus the cloth's
   * ease — more at the elbow (sElbow), a little at the cuff.
   */
  function sleeveRings(arm, shirt, sA, sHem, s1, sElbow, n = 30, M = 24, blend = 0.07) {
    const outline = (pts, sc, half) => {
      const r = new Array(M).fill(0);
      for (const q of pts) {
        if (Math.abs(q[0] - sc) > half) continue;
        const th = Math.atan2(q[2], q[1]),
          k = ((Math.round((th / (2 * PI)) * M) % M) + M) % M;
        r[k] = Math.max(r[k], Math.hypot(q[1], q[2]));
      }
      for (let pass = 0; pass < M && r.some(x => !x) && r.some(x => x); pass++)
        for (let k = 0; k < M; k++) if (!r[k]) r[k] = Math.max(r[(k + 1) % M], r[(k + M - 1) % M]) * 0.999;
      for (let pass = 0; pass < 2; pass++) {
        const c = r.slice();
        for (let k = 0; k < M; k++) r[k] = 0.25 * c[(k + M - 1) % M] + 0.5 * c[k] + 0.25 * c[(k + 1) % M];
      }
      return r;
    };
    const hemR = outline(shirt, sHem - 0.01, 0.012),
      rings = [],
      s0 = sA + 0.03;
    for (let j = 0; j <= n; j++) {
      const sc = s0 + ((s1 - s0) * j) / n,
        a = outline(arm, sc, 0.014),
        sh = sc <= sHem ? outline(shirt, sc, 0.012) : null,
        elbow = Math.exp(-(((sc - sElbow) / 0.07) ** 2)),
        cuff = clamp((sc - (s1 - 0.05)) / 0.05),
        ease = 0.007 + 0.006 * elbow + 0.004 * cuff,
        k = sm(0, blend, sc - sHem),
        r = a.map((x, i) => {
          const fit = (x || 0.03) + ease;
          if (sh) return Math.max((sh[i] || hemR[i] || 0) + 0.003 * sm(0, 0.025, sc - s0), fit * sm(-0.01, 0.04, sc - s0) + (sh[i] || 0) * (1 - sm(-0.01, 0.04, sc - s0)));
          return (hemR[i] ? hemR[i] + 0.003 : fit) * (1 - k) + fit * k;
        });
      rings.push({ s: sc, r, t: j / n });
    }
    return rings;
  }
  let CREASE_SEQ = 0;
  /**
   * The Vitruvian rig's crease joints at rest: the elbows (the inner elbow faces forward), the knees (the back of the
   * knee) and the ankles (the trousers break at the front, a few centimetres above the foot). wp(name) → a bone's rest
   * world position, bone(name) → the bone or undefined. Null when the rig lacks a limb.
   */
  function vitCreaseJoints(T3, wp, bone) {
    const need = ['upper_arm.L', 'forearm.L', 'hand.L', 'upper_arm.R', 'forearm.R', 'hand.R', 'thigh.L', 'shin.L', 'foot.L', 'thigh.R', 'shin.R', 'foot.R'];
    if (need.some(n => !bone(n))) return null;
    const P = n => wp(n),
      fwd0 = bone('toe.L') ? P('toe.L').sub(P('foot.L')) : new T3.Vector3(0, 0, 1);
    fwd0.y = 0;
    if (fwd0.lengthSq() < 1e-8) fwd0.set(0, 0, 1);
    fwd0.normalize();
    const joint = (id, at, a, b, width, inner, bones) => {
      const axis = P(b).sub(P(a)).normalize(),
        f = fwd0.clone().addScaledVector(axis, -fwd0.dot(axis)).normalize();
      return { id, at: at.toArray(), axis: axis.toArray(), fwd: f.toArray(), width, inner, bones };
    };
    const out = [];
    for (const [S, k] of [['L', 0], ['R', 1]]) {
      out.push(joint(1 + k, P('forearm.' + S), 'upper_arm.' + S, 'hand.' + S, 0.075, 1, new RegExp('^DEF-(upper_arm|forearm)' + S)));
      out.push(joint(3 + k, P('shin.' + S), 'thigh.' + S, 'foot.' + S, 0.085, -1, new RegExp('^DEF-(thigh|shin)' + S)));
      out.push(joint(5 + k, P('foot.' + S).add(new T3.Vector3(0, 0.05, 0)), 'shin.' + S, 'foot.' + S, 0.06, 1, new RegExp('^DEF-(shin|foot)' + S)));
    }
    return out;
  }
  /** A joint's bend (radians off its rest angle) between two bones' world directions now. */
  function jointBend(T3, a, b, rest) {
    const ya = new T3.Vector3(0, 1, 0).applyQuaternion(a.getWorldQuaternion(new T3.Quaternion())),
      yb = new T3.Vector3(0, 1, 0).applyQuaternion(b.getWorldQuaternion(new T3.Quaternion()));
    return Math.max(0, ya.angleTo(yb) - rest);
  }
  const FINGERS = { thumb: 0, index: 1, middle: 2, ring: 3, pinky: 4 };
  /**
   * The curl axes of a skeleton's hands, in the rest pose's world frame: { [side]: { palm, [finger]: { axis, bones } } }.
   * nameOf(side, finger, knuckle 1–3) → the rig's bone name; pos(name) → its rest world position (null when the rig
   * has no such bone). The palm faces the thumb's side; each finger turns about the axis across it in the palm's plane.
   */
  function handAxes(T3, pos, nameOf, sides) {
    const out = {};
    for (const s of sides) {
      const at = (f, j) => pos(nameOf(s, f, j)),
        i1 = at('index', 1),
        p1 = at('pinky', 1),
        m1 = at('middle', 1),
        m2 = at('middle', 2),
        th = at('thumb', 3);
      if (!i1 || !p1 || !m1 || !m2) continue;
      const across = p1.clone().sub(i1).normalize(),
        palm = new T3.Vector3().crossVectors(m2.clone().sub(m1).normalize(), across).normalize();
      if (th && th.clone().sub(m1).dot(palm) < 0) palm.negate();
      const H = { palm, Q: new T3.Quaternion() };
      for (const f in HAND_CURL) {
        const a = at(f, 1),
          b = at(f, 2);
        if (!a || !b) continue;
        const df = b.clone().sub(a).normalize(),
          // a relaxed hand closes its fan: each finger leans toward the middle one at its knuckle
          side = f === 'middle' || f === 'thumb' ? 0 : Math.sign(new T3.Vector3().crossVectors(palm, df).dot(m1.clone().sub(a))) || 0;
        H[f] = { axis: new T3.Vector3().crossVectors(df, palm).normalize(), close: new T3.Quaternion().setFromAxisAngle(palm, side * (HAND_CLOSE[f] || 0)), bones: [1, 2, 3].map(j => nameOf(s, f, j)) };
      }
      out[s] = H;
    }
    return out;
  }
  /** Curls one hand (handAxes) to the relaxed hand plus the idle's micro-motion; setW(name, worldQuaternion). */
  function handPose(hands, s, i, I, setW, scale = 1) {
    const H = hands[s];
    if (!H) return;
    for (const f in HAND_CURL) {
      const F = H[f];
      if (!F) continue;
      const m = I ? I.hand(i, FINGERS[f]) : 0,
        sc = typeof scale === 'function' ? scale(f) : scale;
      HAND_CURL[f].forEach((a, j) => {
        H.Q.setFromAxisAngle(F.axis, a * sc + m * (j ? 0.7 : 1) * Math.min(1, sc));
        if (!j) H.Q.multiply(F.close);
        setW(F.bones[j], H.Q);
      });
    }
  }
  const GAZES = { away: [0.6, -0.1], down: [0.05, -0.7], up: [0.05, 0.55], left: [-0.7, -0.05], right: [0.7, -0.05], side: [0.75, -0.05] };
  /**
   * The eyes of a person: `options.gaze` — 'camera' (default: the eyes find the lens), 'away' 'down' 'up' 'left' 'right'
   * 'side', [x, y] (head-relative, −1…1), { at: [x, y, z] } (a point in the world), { subject: n } (the head of the shot's
   * subject n), or a track [[time | '@word', gaze], …] whose every change is a saccade (the eyes lead, 60 ms). Over the
   * target the fixations jump (saccadeAt); the pupils differ by a seeded 2–7 % (anisocoria) and breathe slowly (hippus).
   * Returns drive(eyes, t, env), called by every realistic body each frame after its head is posed.
   */
  /** What is wrong with a gaze (null when it can be read). */
  function gazeProblem(g) {
    const one = v =>
      v === 'camera' || v === 'lens' || GAZES[v] || (Array.isArray(v) && v.length === 2 && v.every(n => typeof n === 'number' && n >= -1 && n <= 1)) || (v && typeof v === 'object' && !Array.isArray(v) && ((Array.isArray(v.at) && v.at.length === 3) || Number.isInteger(v.subject)));
    const list = `'camera', 'conversation', ${Object.keys(GAZES).map(k => `'${k}'`).join(', ')}, [x, y] (−1…1), { at: [x, y, z] }, { subject: n }, or a track [[time | '@word', gaze], …]`;
    if (Array.isArray(g) && Array.isArray(g[0])) {
      for (const k of g) if (!(Array.isArray(k) && k.length === 2 && (typeof k[0] === 'number' || (typeof k[0] === 'string' && k[0][0] === '@')) && one(k[1]))) return `track key ${JSON.stringify(k)} — [time | '@word', gaze] with a gaze of ${list}`;
      return null;
    }
    return g === 'conversation' || one(g) ? null : `${JSON.stringify(g)} — ${list}`;
  }
  /**
   * The gaze mood 'conversation': a speaker holds the lens, but at the start of a phrase of three words or more often
   * looks away (55 %, seeded) — up and to a side, or to the side — while finding the words, and comes back 0.45–1.25 s
   * in (gaze aversion while planning speech). → a gaze track [[time, gaze], …]; without words, the lens.
   */
  const AVERT = [[0.45, 0.3], [-0.45, 0.3], [0.55, -0.05], [-0.55, -0.05], [0.12, 0.5]];
  function conversationGaze(words, seed) {
    const tr = [[0, 'camera']];
    for (const p of phrasesOf(words)) {
      if (p.n < 3 || hash(seed + 31, p.i) >= 0.55) continue;
      const d = AVERT[Math.floor(hash(seed + 37, p.i) * AVERT.length)],
        back = p.t0 + 0.45 + 0.8 * hash(seed + 41, p.i);
      tr.push([Math.max(0, p.t0 - 0.12), [d[0] * 0.75, d[1] * 0.75]], [Math.min(back, p.t1), 'camera']);
    }
    return tr;
  }
  function eyeDriver(o, seed, S) {
    const g = o.gaze == null ? 'camera' : o.gaze,
      isTrack = Array.isArray(g) && Array.isArray(g[0]),
      at = v => (typeof v === 'number' ? v : S && S.at ? S.at(v) : 0),
      track = withGlances((isTrack ? g.map(([t, v]) => [at(t), v]) : g === 'conversation' ? conversationGaze(S && S.words, seed) : [[0, g]]).sort((a, b) => a[0] - b[0]), isTrack ? null : o.glances),
      odd = hash(seed + 41, 0) < 0.5 ? 0 : 1, // the larger pupil
      aniso = 0.02 + 0.05 * hash(seed + 43, 0),
      Q = EYEQ,
      T = window.THREE;
    if (!Q.a) Object.assign(Q, { a: new T.Quaternion(), b: new T.Quaternion(), p: new T.Vector3(), m: new T.Matrix4(), up: new T.Vector3(0, 1, 0) });
    // one target's rotation for eye e (in its parent's frame) → into quaternion q
    const aimAt = (e, v, env, q) => {
      let pt = null;
      if (v === 'camera' || v === 'lens') pt = env.cam.position;
      else if (v && !Array.isArray(v) && Array.isArray(v.at)) pt = Q.p.fromArray(v.at);
      else if (v && !Array.isArray(v) && v.subject != null && env.heads) pt = env.heads(v.subject);
      if (pt) {
        // as Object3D.lookAt for a non-camera object: +z toward the point, in the parent's frame
        const wp = e.getWorldPosition(new T.Vector3());
        Q.m.lookAt(pt, wp, Q.up);
        q.setFromRotationMatrix(Q.m);
        if (e.parent) q.premultiply(e.parent.getWorldQuaternion(new T.Quaternion()).invert());
        return q;
      }
      const d = Array.isArray(v) ? v : GAZES[v] || GAZES.away;
      return q.setFromEuler(new T.Euler(-d[1] * 0.35, d[0] * 0.45, 0));
    };
    return function drive(eyes, t, env) {
      let i = 0;
      while (i < track.length - 1 && track[i + 1][0] <= t) i++;
      const k = i > 0 ? Math.min(1, Math.max(0, (t - track[i][0]) / 0.06)) : 1,
        e2 = k * k * (3 - 2 * k),
        sac = saccadeAt(t, seed),
        hip = R.noise ? (R.noise.n1(t * 0.23, seed + 47) - 0.5) * 0.05 + (R.noise.n1(t * 0.9, seed + 53) - 0.5) * 0.012 : 0;
      eyes.forEach((e, n) => {
        aimAt(e, track[i][1], env, Q.b);
        if (e2 < 1) Q.b.slerpQuaternions(aimAt(e, track[i - 1][1], env, Q.a).clone(), Q.b.clone(), e2);
        e.quaternion.copy(Q.b);
        e.rotateY(sac[0]); // both eyes jump together
        e.rotateX(sac[1]);
        const pu = e.userData.pupil;
        if (pu) pu.scale.setScalar((1 + hip) * (n === odd ? 1 + aniso : 1));
        if (e.userData.look) e.userData.look(env.cam, env.key, env.catch);
      });
    };
  }
  // ── the face's own life (stage 5): blinks, the breath before a phrase, brow flashes, a face never frozen ─────
  /**
   * The phrases of a scene's words [{ w, t0, t1 }] — runs of words under `gap` (0.2 s) apart → [{ t0, t1, n, i }],
   * cached per words array. A phrase is what one breath carries; the pause before it is where a person inhales.
   */
  const PHRASES = new WeakMap();
  function phrasesOf(words, gap = 0.2) {
    if (!Array.isArray(words) || !words.length) return [];
    let f = PHRASES.get(words);
    if (f) return f;
    f = [];
    let cur = null;
    words.forEach((w, i) => {
      if (cur && w.t0 - cur.t1 < gap) {
        cur.t1 = w.t1;
        cur.n++;
      } else f.push((cur = { t0: w.t0, t1: w.t1, n: 1, i }));
    });
    PHRASES.set(words, f);
    return f;
  }
  /**
   * The blinks of a person: a renewal process, never a clock — intervals of 2.2–6.8 s (mean ≈ 4 s, a skewed seeded
   * draw), now and then a double (12 %) or a half blink (18 %: the lids close to 0.55–0.8). Returns [[centre, depth], …]
   * up to `until`, cached per seed.
   */
  const BLINKS = new Map();
  function blinkPlan(seed, until) {
    let f = BLINKS.get(seed);
    if (!f) BLINKS.set(seed, (f = [[-0.4 - hash(seed + 5, 0) * 3, 1]]));
    let k = f.length;
    while (f[f.length - 1][0] < until + 1) {
      const c = f[f.length - 1][0] + 2.2 + 4.6 * Math.pow(hash(seed + 3, k), 1.4),
        depth = hash(seed + 9, k) < 0.18 ? 0.55 + 0.25 * hash(seed + 11, k) : 1;
      f.push([c, depth]);
      if (hash(seed + 7, k) < 0.12) f.push([c + 0.3 + 0.08 * hash(seed + 13, k), depth]);
      k++;
    }
    return f;
  }
  /**
   * Blinks that talking brings: at the end of a phrase (a pause of 0.2 s or more after it) a person usually blinks
   * (60 %, seeded per phrase), and the scheduled blinks within 1 s of it give way. → [[centre, depth], …]
   */
  function speechBlinks(words, seed) {
    return phrasesOf(words)
      .filter((p, i, a) => (i + 1 < a.length ? a[i + 1].t0 - p.t1 >= 0.2 : true) && hash(seed + 17, p.i) < 0.6)
      .map(p => [p.t1 + 0.12 + 0.1 * hash(seed + 19, p.i), 1]);
  }
  /** One blink's closure: quick to close (75 ms), a 30 ms hold, slower to open (150 ms). */
  const lidCurve = d => (d < 0 ? sm(-0.075, 0, d) : d < 0.03 ? 1 : 1 - sm(0.03, 0.18, d));
  /** The lids' closure 0…1 at time t (blinkPlan; with words, speechBlinks and the plan giving way around them). Pure. */
  function blinkAt(t, seed, words) {
    const plan = blinkPlan(seed, t + 1),
      sp = words ? speechBlinks(words, seed) : [];
    let v = 0;
    for (const [c, depth] of plan) {
      if (c < t - 0.4) continue;
      if (c > t + 0.2) break;
      if (sp.some(b => Math.abs(b[0] - c) < 1)) continue;
      v = Math.max(v, lidCurve(t - c) * depth);
    }
    for (const [c, depth] of sp) if (Math.abs(t - c) < 0.4) v = Math.max(v, lidCurve(t - c) * depth);
    return v;
  }
  /** An animal's blinks (unchanged by stage 5): one in each 3.6 s slot, now and then a double. Pure. */
  function slotBlinkAt(t, seed) {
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
  /** The breath taken before a phrase: 0…1 over the 0.5 s before each phrase that follows a pause of 0.2 s or more (or opens the scene). Pure. */
  function inhaleAt(words, t) {
    let v = 0;
    const ph = phrasesOf(words);
    ph.forEach((p, i) => {
      const room = i ? p.t0 - ph[i - 1].t1 : p.t0 + 1;
      if (room < 0.2) return;
      const len = Math.min(0.5, room - 0.04),
        k = (t - (p.t0 - len - 0.03)) / len;
      if (k > 0 && k < 1.15) v = Math.max(v, k < 1 ? Math.sin(k * PI * 0.5) : 1 - (k - 1) / 0.15);
    });
    return clamp(v);
  }
  /**
   * The face's small life (`options.micro`, default on): conversational brow flashes on the long words of a phrase
   * (seeded, one in three), the lips parting for the breath before a phrase, and a slow drift of the smile, the brows
   * and the squint that never repeats. Returns weights to add, and the inhale. Pure.
   */
  function microAt(t, seed, words) {
    const w = {},
      sm2 = driftAt(t, seed, 400, 0.45),
      br = driftAt(t, seed, 410, 0.8);
    w.smile = 0.07 * Math.max(0, 0.35 + sm2);
    w.browUp = 0.05 * Math.max(0, br);
    w.browDown = 0.04 * Math.max(0, -br);
    w.squint = 0.04 * Math.max(0, 0.2 + driftAt(t, seed, 420, 0.7));
    const inhale = words ? inhaleAt(words, t) : 0;
    if (words) {
      let flash = 0;
      for (let i = 0; i < words.length; i++) {
        const x = words[i];
        if (x.t0 > t + 0.2) break;
        if (x.t0 < t - 1) continue;
        if ((x.w || '').replace(/[^a-z]/gi, '').length < 5 || hash(seed + 23, i) > 0.36) continue;
        const d = t - (x.t0 - 0.12);
        flash = Math.max(flash, d < 0 ? sm(-0.12, 0, d) : 1 - sm(0.15, 0.75, d));
      }
      w.browUp += 0.3 * flash;
      w.jawOpen = 0.08 * inhale;
    }
    return { weights: w, inhale };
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
    const expr = expressionAt(rig.poses, t),
      emo = rig.emotions && rig.emotions.length ? emotionAt(rig.emotions, t) : null,
      micro = rig.micro === false ? null : microAt(t, rig.seed || 1, rig.mouth ? rig.words : null);
    add(faceKeys(rig.face, t));
    add(expr);
    if (emo) add(emo);
    const lis = rig.listen ? listenAt(rig.listen, t) : null,
      fl = rig.flinch && rig.flinch.length ? flinchAt(rig.flinch, t) : null;
    if (lis) add(lis.weights);
    if (micro) add(micro.weights);
    let talking = 0;
    if (rig.mouth) {
      const taps = [-0.05, -0.025, 0, 0.025, 0.05],
        tw = [1, 2, 3, 2, 1],
        lips = {};
      let heard = 0;
      taps.forEach((d, n) => {
        const v = rig.mouth(t + d);
        if (v) heard += tw[n];
        const ww = visemeWeights(v, !v ? null : v.cons !== undefined ? v.cons : consonantAt(rig.words, t + d)); // the phoneme's own consonant (modules/kinetic.js), else the letters'
        for (const key in ww) lips[key] = (lips[key] || 0) + (ww[key] * tw[n]) / 9;
      });
      talking = heard / 9;
      if (talking > 0) for (const key of ['jawOpen', 'mouthClose', 'mouthWide', 'mouthRound', 'mouthFV', 'mouthTeeth']) w[key] = lerp(w[key] || 0, lips[key] || 0, talking);
    }
    if (fl) for (const key in fl.weights) w[key] = Math.max(w[key] || 0, fl.weights[key]); // the flinch's shut eyes and brows
    if (rig.blink !== false) {
      const b = blinkAt(t, rig.seed || 1, rig.micro === false || !rig.mouth ? null : rig.words) * (1 - clamp((w.browUp || 0) - 0.6) * 2); // wide eyes in surprise do not blink
      w.blinkL = Math.max(w.blinkL || 0, b);
      w.blinkR = Math.max(w.blinkR || 0, b);
    }
    for (const key in w) w[key] = clamp(w[key]);
    const eh = emo || {};
    return { weights: w, head: { tilt: (expr._tilt || 0) + (eh._tilt || 0), nod: (expr._nod || 0) + (eh._nod || 0) + (lis ? lis.nod : 0) + (fl ? fl.nod : 0), turn: (expr._turn || 0) + (eh._turn || 0) }, talking, inhale: micro ? micro.inhale : 0 };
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
        const ytop = MOUTH.y + 0.015 + 0.1 * sm(MOUTH.w - 0.005, 0.2, ax),
          k = sm(ytop, MOUTH.y - 0.009, y) * sm(0.56, 0.68, y) * sm(-0.14, 0.04, z),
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
        const k = sm(MOUTH.y, MOUTH.y - 0.02, y) * sm(MOUTH.y - 0.056, MOUTH.y - 0.031, y) * sm(MOUTH.w + 0.02, MOUTH.w - 0.02, ax) * front;
        return [0, 0.013 * k, -0.014 * k];
      }
      case 'mouthTeeth':
        return [0, (dyM > 0 ? 0.007 : -0.004) * lips, 0];
      case 'smile': {
        const c = g2(ax - MOUTH.w * 0.95, 0.035) * g2(dyM, 0.035) * front,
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

  // ── animals (metres, facing +z), from their conformation ─────────────────
  const COATS = {
    dog: { golden: '#c4934f', black: '#1b1918', chocolate: '#583824', white: '#e9e2d4', grey: '#8a8580' },
    cat: { tabby: '#9a7a58', ginger: '#c9773a', black: '#1a1817', grey: '#7d7b7a', white: '#ece7de' },
    horse: { bay: '#6a3a1e', chestnut: '#8a4a24', black: '#1a1716', grey: '#a19d98', white: '#e7e2d8' },
  };
  // The breed standards, as numbers. A retriever (FCI 111/122): 0.58 m at the withers, the body 10 % longer than tall, the
  // chest reaching the elbows (half the height), the head 40 % of the height with skull and muzzle of equal length and a
  // marked stop. A domestic cat: a 0.25 m body, the skull 9 cm wide, eyes 21 mm across, set 5 cm apart. A horse (a
  // riding horse of 1.6 m): the body as long as the horse is tall, the barrel's depth equal to the leg's length, the head
  // 0.6 m (≈ the neck's top line), the cannon short, the hock level with the chestnut of the foreleg.
  const BREED = {
    dog: { withers: 0.58, length: 0.64, chest: 0.29, head: 0.23, stop: 0.5 },
    cat: { body: 0.25, skull: 0.09, eye: 0.0105, eyeGap: 0.05 },
    horse: { withers: 1.6, length: 1.6, chest: 0.8, head: 0.6 },
  };
  /** A paw: the pad's mass and four toes in front (a digitigrade foot), at (x, z), as limb `limb`. */
  const paw = (x, z, r, color, limb) => [
    { s: 'ell', at: [x, r * 0.75, z], r: [r, r * 0.75, r * 1.25], color, k: 0.015, mirror: true, limb },
    ...[-1.1, -0.38, 0.38, 1.1].map(u => ({ s: 'sph', at: [x + u * r * 0.42, r * 0.42, z + r * (1.05 - Math.abs(u) * 0.2)], r: r * 0.42, color, k: 0.008, mirror: true, limb })),
  ];
  /** The body, head and tail of an animal: { body, head, tail, pivots, eyes, lids, height, … }. Pure. */
  function animalParts(kind, o = {}) {
    const C = COATS[kind],
      coat = colour(o.color, C, Object.keys(C)[0]),
      dark = mixHex(coat, '#000000', 0.6),
      pale = mixHex(coat, '#ffffff', 0.35),
      tipC = '#fff6ea'; // the fur shader multiplies the coat by the tip: near white, a little lighter at the ends
    if (kind === 'dog') {
      const D = BREED.dog,
        lx = 0.072, // the forelegs' x
        hx = 0.08; // the hind legs'
      return {
        coat,
        body: { res: 112, min: [-0.2, -0.01, -0.5], max: [0.2, 0.72, 0.46], parts: [
          { s: 'ell', at: [0, 0.43, 0.08], r: [0.115, 0.145, 0.2], color: coat }, // the ribcage, deep to the elbows
          { s: 'ell', at: [0, 0.4, 0.22], r: [0.095, 0.115, 0.09], color: coat, k: 0.08 }, // the forechest
          { s: 'ell', at: [0, 0.46, -0.14], r: [0.09, 0.085, 0.15], color: coat, k: 0.1 }, // the loin, tucked up under
          { s: 'ell', at: [0, 0.47, -0.27], r: [0.105, 0.105, 0.11], color: coat, k: 0.09 }, // the croup
          { s: 'ell', at: [0.085, 0.47, 0.18], r: [0.035, 0.1, 0.07], color: coat, k: 0.06, mirror: true, rot: [0.45, 0, 0] }, // the shoulder blades
          { s: 'cap', at: [0, 0.48, 0.2], to: [0, 0.63, 0.34], r: [0.085, 0.062], color: coat, k: 0.08 }, // the neck, at 45°
          { s: 'ell', at: [hx, 0.41, -0.26], r: [0.042, 0.1, 0.075], color: coat, k: 0.07, mirror: true }, // the thighs
          { s: 'ell', at: [0, 0.33, 0.12], r: [0.09, 0.08, 0.13], color: pale, paint: 0.35, blend: 0.05 }, // the paler chest
          // forelegs (limb 0): upper arm back to the elbow, the forearm straight down, the wrist, the pastern sloping forward
          { s: 'cap', at: [lx, 0.4, 0.24], to: [lx, 0.28, 0.15], r: [0.045, 0.034], color: coat, k: 0.03, mirror: true, limb: 0 },
          { s: 'sph', at: [lx, 0.275, 0.14], r: 0.03, color: coat, k: 0.02, mirror: true, limb: 0 }, // the elbow
          { s: 'ell', at: [lx, 0.225, 0.155], r: [0.025, 0.055, 0.027], color: coat, k: 0.025, mirror: true, limb: 0 }, // the forearm's muscle
          { s: 'cap', at: [lx, 0.27, 0.155], to: [lx, 0.075, 0.175], r: [0.027, 0.019], color: coat, k: 0.02, mirror: true, limb: 0 },
          { s: 'sph', at: [lx, 0.075, 0.175], r: 0.021, color: coat, k: 0.015, mirror: true, limb: 0 }, // the carpus
          { s: 'cap', at: [lx, 0.075, 0.175], to: [lx, 0.035, 0.195], r: [0.019, 0.021], color: coat, k: 0.012, mirror: true, limb: 0 },
          ...paw(lx, 0.205, 0.029, coat, 0),
          // hind legs (limb 1): the thigh, the stifle forward, the gaskin back to the hock, the metatarsus nearly upright
          { s: 'cap', at: [hx, 0.43, -0.28], to: [hx, 0.29, -0.2], r: [0.05, 0.036], color: coat, k: 0.04, mirror: true, limb: 1 },
          { s: 'cap', at: [hx, 0.29, -0.2], to: [hx, 0.14, -0.33], r: [0.034, 0.02], color: coat, k: 0.025, mirror: true, limb: 1 },
          { s: 'ell', at: [hx, 0.24, -0.25], r: [0.03, 0.065, 0.038], color: coat, k: 0.02, mirror: true, limb: 1, rot: [-0.7, 0, 0] }, // the gaskin
          { s: 'sph', at: [hx, 0.14, -0.34], r: 0.02, color: coat, k: 0.015, mirror: true, limb: 1 }, // the hock's point
          { s: 'cap', at: [hx, 0.14, -0.33], to: [hx, 0.035, -0.3], r: [0.019, 0.019], color: coat, k: 0.015, mirror: true, limb: 1 },
          ...paw(hx, -0.285, 0.029, coat, 1),
          { s: 'box', at: [0, -0.25, 0], r: [1, 0.25, 1], round: 0, cut: true, k: 0.01 },
        ] },
        headPivot: [0, 0.62, 0.34],
        head: { res: 112, min: [-0.12, 0.56, 0.3], max: [0.12, 0.8, 0.7], parts: [
          { s: 'ell', at: [0, 0.705, 0.42], r: [0.068, 0.068, 0.085], color: coat }, // the skull
          { s: 'ell', at: [0.05, 0.69, 0.45], r: [0.035, 0.038, 0.05], color: coat, k: 0.04, mirror: true }, // the cheeks (the masseters)
          { s: 'ell', at: [0.03, 0.742, 0.49], r: [0.026, 0.016, 0.026], color: coat, k: 0.03, mirror: true }, // the brows over the stop
          { s: 'cap', at: [0, 0.695, 0.5], to: [0, 0.68, 0.615], r: [0.044, 0.036], color: coat, k: 0.035 }, // the muzzle, as long as the skull
          { s: 'ell', at: [0.028, 0.652, 0.56], r: [0.024, 0.03, 0.06], color: coat, k: 0.025, mirror: true }, // the flews (upper lips) hang
          { s: 'cap', at: [0, 0.64, 0.46], to: [0, 0.645, 0.595], r: [0.03, 0.02], color: coat, k: 0.03 }, // the lower jaw
          { s: 'ell', at: [0, 0.688, 0.635], r: [0.024, 0.019, 0.016], color: '#141112', k: 0.012 }, // the nose leather
          { s: 'ell', at: [0.009, 0.69, 0.647], r: [0.006, 0.004, 0.006], cut: true, k: 0.004, mirror: true }, // the nostrils
          { s: 'ell', at: [0, 0.69, 0.637], r: [0.027, 0.022, 0.02], color: '#141112', paint: 0.95, blend: 0.003 },
          { s: 'cap', at: [0.03, 0.648, 0.5], to: [0.024, 0.648, 0.6], r: [0.006, 0.006], color: '#2a1a18', paint: 0.7, blend: 0.006, mirror: true }, // the lip line
          { s: 'ell', at: [0.045, 0.722, 0.49], r: [0.017, 0.013, 0.018], cut: true, k: 0.01, mirror: true }, // the eye sockets
          { s: 'ell', at: [0.072, 0.675, 0.425], r: [0.016, 0.066, 0.046], color: mixHex(coat, '#000000', 0.12), k: 0.03, mirror: true, rot: [0, 0.12, 0.1] }, // the drop ears: a thick leaf
          { s: 'sph', at: [0.058, 0.74, 0.42], r: 0.028, color: coat, k: 0.03, mirror: true }, // where they fold
        ] },
        eyes: { at: [0.045, 0.722, 0.478], r: 0.0125, iris: 0.82, color: colour(o.eyes, EYES, '#4a2a14'), pupil: 0.5, turn: 0.32, lid: mixHex(coat, '#000000', 0.7) },
        tailPivot: [0, 0.5, -0.36],
        tail: { res: 64, min: [-0.06, 0.22, -0.7], max: [0.06, 0.56, -0.33], parts: [
          { s: 'cap', at: [0, 0.5, -0.36], to: [0, 0.42, -0.5], r: [0.032, 0.022], color: coat },
          { s: 'cap', at: [0, 0.42, -0.5], to: [0, 0.3, -0.58], r: [0.022, 0.01], color: coat, k: 0.03 },
        ] },
        fur: { length: 0.02, droop: 0.6, freq: 40, lean: 0.25, thin: 0.6, tip: tipC },
        breed: D,
        height: 0.78, wide: 1.4, turn: 30, focus: [0, 0.7, 0.55],
      };
    }
    if (kind === 'cat') {
      const K = BREED.cat;
      return {
        coat,
        stripes: o.color == null || o.color === 'tabby',
        body: { res: 104, min: [-0.15, -0.01, -0.22], max: [0.15, 0.32, 0.17], parts: [
          { s: 'ell', at: [0, 0.14, -0.02], r: [0.07, 0.125, 0.08], color: coat, rot: [0.4, 0, 0] }, // the torso, sitting up at 50°
          { s: 'ell', at: [0, 0.07, -0.06], r: [0.08, 0.065, 0.095], color: coat, k: 0.06 }, // the hips on the ground
          { s: 'ell', at: [0.062, 0.08, -0.05], r: [0.035, 0.068, 0.085], color: coat, k: 0.035, mirror: true }, // the haunches, folded
          { s: 'ell', at: [0.048, 0.013, 0.02], r: [0.019, 0.012, 0.05], color: coat, k: 0.02, mirror: true }, // the hind feet, flat in front of them
          { s: 'cap', at: [0, 0.2, 0.04], to: [0, 0.26, 0.07], r: [0.045, 0.04], color: coat, k: 0.05 }, // the neck
          { s: 'ell', at: [0, 0.18, 0.06], r: [0.05, 0.07, 0.035], color: pale, paint: 0.55, blend: 0.03 }, // the bib
          // forelegs (limb 0), straight under the chest
          { s: 'cap', at: [0.028, 0.18, 0.06], to: [0.028, 0.13, 0.065], r: [0.022, 0.018], color: coat, k: 0.02, mirror: true, limb: 0 },
          { s: 'cap', at: [0.028, 0.13, 0.065], to: [0.028, 0.025, 0.085], r: [0.015, 0.011], color: coat, k: 0.015, mirror: true, limb: 0 },
          ...paw(0.028, 0.09, 0.016, pale, 0),
          // the tail round the paws (limb 1)
          { s: 'cap', at: [0.07, 0.025, -0.13], to: [0.11, 0.018, 0.0], r: [0.016, 0.014], color: coat, k: 0.02, limb: 1 },
          { s: 'cap', at: [0.11, 0.018, 0.0], to: [0.06, 0.014, 0.12], r: [0.014, 0.011], color: dark, k: 0.02, limb: 1 },
          { s: 'box', at: [0, -0.25, 0], r: [1, 0.25, 1], round: 0, cut: true, k: 0.01 },
        ] },
        headPivot: [0, 0.26, 0.07],
        head: { res: 104, min: [-0.08, 0.24, 0.01], max: [0.08, 0.41, 0.17], parts: [
          { s: 'ell', at: [0, 0.31, 0.075], r: [K.skull / 2, 0.044, 0.047], color: coat }, // the skull: round, as wide as long
          { s: 'ell', at: [0.034, 0.296, 0.09], r: [0.024, 0.026, 0.032], color: coat, k: 0.03, mirror: true }, // the cheeks (the jowls)
          { s: 'ell', at: [0.015, 0.29, 0.118], r: [0.017, 0.013, 0.016], color: pale, k: 0.015, mirror: true }, // the whisker pads
          { s: 'sph', at: [0, 0.276, 0.11], r: 0.011, color: pale, k: 0.012 }, // the chin
          { s: 'cap', at: [0, 0.322, 0.11], to: [0, 0.305, 0.128], r: [0.012, 0.01], color: coat, k: 0.015 }, // the short nose bridge
          { s: 'ell', at: [0, 0.302, 0.133], r: [0.008, 0.005, 0.005], color: '#c98a86', k: 0.005 }, // the nose leather
          { s: 'ell', at: [0, 0.302, 0.134], r: [0.009, 0.006, 0.006], color: '#c98a86', paint: 0.9, blend: 0.003 },
          { s: 'cap', at: [0.028, 0.345, 0.07], to: [0.043, 0.392, 0.064], r: [0.021, 0.003], color: coat, k: 0.012, mirror: true }, // the ears: cones…
          { s: 'cap', at: [0.028, 0.35, 0.083], to: [0.041, 0.386, 0.074], r: [0.014, 0.002], cut: true, k: 0.004, mirror: true }, // …hollow in front
          { s: 'ell', at: [0.036, 0.37, 0.078], r: [0.011, 0.018, 0.004], color: '#d8a49c', paint: 0.5, blend: 0.006, mirror: true },
          { s: 'ell', at: [K.eyeGap / 2, 0.316, 0.113], r: [0.014, 0.011, 0.012], cut: true, k: 0.008, mirror: true }, // the eye sockets
        ] },
        eyes: { at: [K.eyeGap / 2, 0.316, 0.11], r: K.eye * 1.1, iris: 0.92, color: colour(o.eyes, { green: '#7a9a3a', amber: '#c89a2a', blue: '#6a9ac8' }, '#a8a032'), pupil: 0.45, slit: 0.28, turn: 0.2, lid: mixHex(coat, '#000000', 0.65) },
        fur: { length: 0.012, droop: 0.4, freq: 60, lean: 0.2, thin: 0.6, tip: tipC },
        breed: K,
        height: 0.4, wide: 0.8, turn: 15, focus: [0, 0.315, 0.11],
      };
    }
    // the horse
    const Hd = BREED.horse,
      horn = '#2a2420',
      fx = 0.14, // the forelegs' x
      bx = 0.15; // the hind legs'
    const lower = (x, z0, limb) => [
      { s: 'sph', at: [x, 0.52, z0], r: 0.055, color: coat, k: 0.03, mirror: true, limb }, // the knee (the carpus) / the hock
      { s: 'cap', at: [x, 0.52, z0], to: [x, 0.16, z0], r: [0.042, 0.037], color: dark, k: 0.02, mirror: true, limb }, // the cannon: flat and short
      { s: 'sph', at: [x, 0.15, z0 + 0.005], r: 0.048, color: dark, k: 0.02, mirror: true, limb }, // the fetlock
      { s: 'cap', at: [x, 0.15, z0 + 0.005], to: [x, 0.085, z0 + 0.05], r: [0.04, 0.042], color: dark, k: 0.015, mirror: true, limb }, // the pastern, sloping 55°
      { s: 'cap', at: [x, 0.085, z0 + 0.05], to: [x, 0.0, z0 + 0.08], r: [0.05, 0.065], color: horn, k: 0.01, mirror: true, limb }, // the hoof
    ];
    return {
      coat,
      body: { res: 136, min: [-0.42, -0.01, -1.15], max: [0.42, 1.95, 1.15], parts: [
        { s: 'ell', at: [0, 1.2, 0], r: [0.3, 0.36, 0.6], color: coat }, // the barrel: as deep as the leg is long
        { s: 'ell', at: [0, 1.24, 0.5], r: [0.25, 0.36, 0.3], color: coat, k: 0.12 }, // the shoulders and chest
        { s: 'ell', at: [0, 1.28, -0.58], r: [0.27, 0.33, 0.3], color: coat, k: 0.12 }, // the hindquarters
        { s: 'ell', at: [0, 1.46, -0.5], r: [0.2, 0.15, 0.3], color: coat, k: 0.1 }, // the croup
        { s: 'ell', at: [0, 1.5, 0.45], r: [0.12, 0.14, 0.2], color: coat, k: 0.1 }, // the withers
        { s: 'cap', at: [0, 1.32, 0.66], to: [0, 1.82, 0.98], r: [0.21, 0.11], color: coat, k: 0.1 }, // the neck
        { s: 'cap', at: [0, 1.6, 0.62], to: [0, 1.86, 0.94], r: [0.06, 0.045], color: dark, k: 0.05 }, // the crest under the mane
        { s: 'ell', at: [0.2, 1.25, 0.58], r: [0.07, 0.2, 0.14], color: coat, k: 0.08, mirror: true, rot: [0.35, 0, 0] }, // the shoulder blades
        // forelegs (limb 0): the forearm's muscle down to the knee, then bone and tendon
        { s: 'cap', at: [fx, 1.05, 0.6], to: [fx, 0.52, 0.62], r: [0.08, 0.05], color: coat, k: 0.06, mirror: true, limb: 0 },
        ...lower(fx, 0.62, 0),
        // hind legs (limb 1): the thigh to the stifle (forward), the gaskin back to the hock
        { s: 'ell', at: [0.17, 1.12, -0.62], r: [0.11, 0.26, 0.19], color: coat, k: 0.08, mirror: true }, // the thighs
        { s: 'cap', at: [bx, 1.1, -0.55], to: [bx, 0.9, -0.48], r: [0.1, 0.075], color: coat, k: 0.05, mirror: true, limb: 1 }, // to the stifle
        { s: 'cap', at: [bx, 0.9, -0.48], to: [bx, 0.55, -0.76], r: [0.075, 0.045], color: coat, k: 0.04, mirror: true, limb: 1 }, // the gaskin
        { s: 'sph', at: [bx, 0.57, -0.79], r: 0.045, color: coat, k: 0.02, mirror: true, limb: 1 }, // the point of the hock
        ...lower(bx, -0.74, 1),
        { s: 'box', at: [0, -0.25, 0], r: [1, 0.25, 1], round: 0, cut: true, k: 0.01 },
      ] },
      headPivot: [0, 1.8, 0.98],
      head: { res: 120, min: [-0.18, 1.32, 0.82], max: [0.18, 2.14, 1.55], parts: [
        { s: 'ell', at: [0, 1.85, 1.06], r: [0.1, 0.11, 0.12], color: coat }, // the cranium
        { s: 'ell', at: [0.075, 1.72, 1.02], r: [0.05, 0.12, 0.1], color: coat, k: 0.06, mirror: true }, // the jowls (the round cheek)
        { s: 'cap', at: [0, 1.84, 1.12], to: [0, 1.52, 1.39], r: [0.095, 0.07], color: coat, k: 0.07 }, // the long face
        { s: 'ell', at: [0.09, 1.86, 1.12], r: [0.04, 0.025, 0.05], color: coat, k: 0.03, mirror: true }, // the brow over the eye
        { s: 'ell', at: [0, 1.47, 1.42], r: [0.07, 0.078, 0.085], color: mixHex(coat, '#000000', 0.25), k: 0.05 }, // the muzzle
        { s: 'ell', at: [0, 1.405, 1.385], r: [0.048, 0.035, 0.05], color: mixHex(coat, '#000000', 0.3), k: 0.03 }, // the lower lip and chin
        { s: 'cap', at: [0.025, 1.43, 1.47], to: [0.05, 1.43, 1.41], r: [0.004, 0.004], cut: true, k: 0.004, mirror: true }, // the mouth's line
        { s: 'ell', at: [0.042, 1.5, 1.475], r: [0.014, 0.028, 0.018], cut: true, k: 0.01, mirror: true, rot: [0.6, 0.3, 0] }, // the nostrils
        { s: 'cap', at: [0.06, 1.96, 0.99], to: [0.07, 2.09, 0.97], r: [0.034, 0.008], color: coat, k: 0.02, mirror: true }, // the ears…
        { s: 'cap', at: [0.062, 1.98, 1.01], to: [0.07, 2.08, 0.985], r: [0.022, 0.004], cut: true, k: 0.004, mirror: true }, // …hollow in front
        { s: 'ell', at: [0.098, 1.82, 1.1], r: [0.026, 0.022, 0.026], cut: true, k: 0.012, mirror: true }, // the eye sockets
        { s: 'ell', at: [0, 1.84, 1.16], r: [0.03, 0.05, 0.02], color: '#efe9e0', paint: o.color === 'white' ? 0 : 0.8, blend: 0.02 }, // a star
      ] },
      eyes: { at: [0.098, 1.82, 1.1], r: 0.026, iris: 0.86, color: colour(o.eyes, EYES, '#2a1a10'), pupil: 0.55, turn: 0.9, lid: mixHex(coat, '#000000', 0.55) },
      tailPivot: [0, 1.4, -0.86],
      tail: { res: 56, min: [-0.1, 0.65, -1.15], max: [0.1, 1.48, -0.8], parts: [{ s: 'cap', at: [0, 1.4, -0.86], to: [0, 1.15, -0.98], r: [0.06, 0.04], color: dark }, { s: 'cap', at: [0, 1.15, -0.98], to: [0, 0.75, -1.02], r: [0.045, 0.03], color: dark, k: 0.05 }] },
      fur: { length: 0.006, droop: 0.3, freq: 60, lean: 0.4, thin: 0.5, tip: tipC },
      mane: dark,
      breed: Hd,
      height: 2.1, wide: 1.6, turn: 62, focus: [0, 1.7, 1.15],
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
      ? ctx.mat('skin', Object.assign(REAL.skin.params({ tone: o.tone, age: o.age, oil: o.oil, freckles: o.freckles, vertexColors: !!o.vertexColors, maps: o.maps, detail: o.detail }), o.vertexColors ? { vertexColors: true } : {}, o.thick ? { thick: true } : {}))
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
      bp = bodyParts(sp),
      body = new T3.Group(), // the skin and the clothes over it: they breathe together
      skinBody = meshOf(T3, geometry(T3, 'body' + key, { res: { preview: 112, draft: 128, full: 150, ultra: 170 }[tier()] || 128, min: bp.min, max: bp.max, parts: bp.parts }), skinMat),
      hp = headParts(sp, { strands }),
      res = headRes(),
      headGeo = geometry(T3, 'head' + res + key, { res, min: hp.min, max: hp.max, parts: hp.parts, warp: hp.warp || undefined }, true),
      head = meshOf(T3, headGeo, skinMat),
      s = sp.hh / headSpan(sp), // face units → metres: the head (menton to vertex) is one head-height
      root = new T3.Group(),
      pivot = new T3.Group(), // the neck: the head turns about it
      hg = new T3.Group(); // the head in face units
    body.add(skinBody);
    for (const gm of bp.garments) {
      const span = Math.max(...gm.max.map((v, i) => v - gm.min[i]));
      body.add(meshOf(T3, geometry(T3, gm.name + key, { res: Math.round(clamp(span / 0.0065, 64, { preview: 120, draft: 140, full: 170, ultra: 190 }[tier()] || 140)), min: gm.min, max: gm.max, parts: gm.parts }), mat(gm.kind, { color: gm.color })));
    }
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
      const sk = craniumOf(sp), scalp = (x, y, z) => { const dx = x / (0.3 * sk), dy = (y - 1.21) / (0.3 * sk), dz = (z + 0.08) / (0.345 * sk), d = Math.sqrt(dx * dx + dy * dy + dz * dz); return clamp((1.04 - d) / 0.06) * clamp((y - 0.98) / 0.1 + (z < 0.1 ? 0.6 : 0)); }; // prettier-ignore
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
    // eyes; lids with a thickness, an almond opening and lashes on their margins; the tear line and the caruncle
    const seed = (ctx.idleSeed = Math.floor(rng() * 1e5)),
      eyes = [],
      lids = [],
      eyeR = EYE.r * (sp.child ? 1.06 : 1),
      lidR = eyeR * 1.1,
      lidMat = skinOf(ctx, { tone: sp.skin, age: sp.age, oil: o.oil, sss: 0.3, bump: 0.0012, name: 'lid' }),
      wet = (color, sss) => mat('wet', { color, roughness: 0.1, clearcoat: 1, clearcoatRoughness: 0.04, vary: 0, bump: 0, sss: sss || 0, sssCol: '#ff5040' }),
      onLid = (th, ph, r) => new T3.Vector3(r * Math.sin(th) * Math.sin(ph), r * Math.cos(th), r * Math.sin(th) * Math.cos(ph));
    for (const sx of [1, -1]) {
      const e = REAL.eyeball(T3, mat, eyeR, sp.eyes, seed, { glint: 0.07, shaped: true });
      e.position.set(EYE.x * sx, EYE.y, EYE.z);
      eyes.push(e);
      hg.add(e);
      // a lid: the band of a sphere round the eyeball between the fornix (deep in the socket) and its edge at lidEdge(φ)
      const lid = upper => {
        const NP = 30, NT = 7, pos = [], idx = [], uv = [];
        for (let i = 0; i <= NP; i++) {
          const ph = (i / NP - 0.5) * 2 * LID.span, edge = lidEdge(ph, upper, sx), deep = upper ? 0.35 : PI - 0.45; // prettier-ignore
          for (let j = 0; j <= NT; j++) {
            const th = lerp(deep, edge, j / NT),
              p = onLid(th, ph, lidR * (1 + 0.04 * Math.sin((j / NT) * PI))); // a little fuller over the tarsus
            pos.push(p.x, p.y, p.z);
            uv.push(i / NP, j / NT);
          }
        }
        for (let i = 0; i < NP; i++)
          for (let j = 0; j < NT; j++) {
            const a = i * (NT + 1) + j, b = a + NT + 1; // prettier-ignore
            if (upper) idx.push(a, a + 1, b, b, a + 1, b + 1); // facing out of the socket
            else idx.push(a, b, a + 1, b, b + 1, a + 1);
          }
        const g = new T3.BufferGeometry();
        g.setAttribute('position', new T3.Float32BufferAttribute(pos, 3));
        g.setAttribute('uv', new T3.Float32BufferAttribute(uv, 2));
        g.setIndex(idx);
        g.computeVertexNormals();
        const l = new T3.Mesh(g, lidMat);
        l.position.copy(e.position);
        l.castShadow = false;
        // the margin: the lid's thickness, a rounded rim along its edge (1.2 mm)
        const pts = [];
        for (let i = 0; i <= 24; i++) {
          const ph = (i / 24 - 0.5) * 2 * LID.span * 0.98;
          pts.push(onLid(lidEdge(ph, upper, sx) + (upper ? -0.02 : 0.02), ph, lidR * 0.985));
        }
        const rim = new T3.Mesh(new T3.TubeGeometry(new T3.CatmullRomCurve3(pts), 48, 1.25 * MM, 6, false), lidMat);
        rim.castShadow = false;
        l.add(rim);
        hg.add(l);
        return { l, pts };
      };
      const U = lid(true),
        Lo = lid(false),
        up = U.l,
        lo = Lo.l;
      // the tear line: a wet rim inside the lower lid's margin
      const tear = new T3.Mesh(new T3.TubeGeometry(new T3.CatmullRomCurve3(Lo.pts.map(p => p.clone().multiplyScalar(0.975))), 40, 0.6 * MM, 5, false), wet('#e8b8ac'));
      tear.castShadow = false;
      lo.add(tear);
      // the caruncle: the pink fold in the inner corner
      const car = new T3.Mesh(new T3.SphereGeometry(2.6 * MM, 12, 8), wet('#d0817c', 0.4));
      car.scale.set(0.8, 1.15, 0.75);
      const cp = onLid(PI / 2 + 0.04, -sx * LID.span * 0.97, lidR * 0.92);
      car.position.copy(e.position).add(cp);
      car.castShadow = false;
      hg.add(car);
      if (strands) {
        // lashes: a small groom on each lid's margin — the upper one moves with the blink
        const edge = (upper, n, down) =>
            Array.from({ length: n }, (_, i) => {
              const ph = (i / (n - 1) - 0.5) * 2 * LID.span * 0.86, th = lidEdge(ph, upper, sx), p = onLid(th, ph, lidR * 1.01), out = [Math.sin(ph), down, Math.cos(ph)]; // prettier-ignore
              return { p: [p.x, p.y, p.z], n: out, dir: out };
            }),
          lashCol = mixHex(sp.hair.color, '#000000', 0.6);
        up.add(ctx.hair(null, { style: 'lash', roots: edge(true, 46, -0.25), length: 0.021 * (1 + sp.sex * 0.15), color: lashCol, swing: 0, seed: 3 + sx }));
        lo.add(ctx.hair(null, { style: 'lash', roots: edge(false, 26, -0.6), length: 0.011, upcurl: -0.4, color: lashCol, swing: 0, seed: 5 + sx }));
      } else {
        const lash = new T3.Mesh(new T3.TubeGeometry(new T3.CatmullRomCurve3(U.pts.map(p => p.clone().multiplyScalar(1.01))), 40, 0.9 * MM, 4, false), new T3.MeshStandardMaterial({ color: mixHex(sp.hair.color, '#000000', 0.6), roughness: 0.7 }));
        up.add(lash);
      }
      lids.push({ up, lo });
    }
    // the mouth: the teeth on their arches (the lower ones and the tongue ride the jaw), the gums, a dark throat behind
    const enamel = REAL.mat('plastic', { color: sp.age > 60 ? '#ddd2b8' : '#ebe4d4', roughness: 0.28 }),
      gumMat = wet('#b0545c', 0.5),
      // a crown: a rounded box (a superellipsoid), thin at its biting edge, full at the gum
      crownGeo = upper => {
        const g = new T3.SphereGeometry(0.5, 14, 10), p = g.attributes.position; // prettier-ignore
        for (let i = 0; i < p.count; i++) {
          const sq = c => 0.5 * Math.sign(c) * Math.abs(2 * c) ** 0.45,
            y = p.getY(i),
            edge = upper ? 0.5 - y : 0.5 + y; // 0 at the edge … 1 at the gum
          p.setXYZ(i, sq(p.getX(i)) * (0.85 + 0.15 * edge), sq(y), sq(p.getZ(i)) * (0.35 + 0.65 * edge));
        }
        g.computeVertexNormals();
        return g;
      },
      fcT = sp.child ? 0.86 : 1,
      frontGeo = [crownGeo(true), crownGeo(false)],
      backGeo = new T3.SphereGeometry(0.5, 12, 9),
      arch = upper => {
        const g = new T3.Group(),
          crowns = dentalArch(upper, fcT);
        for (const sx of [1, -1])
          for (const [i, c] of crowns.entries()) {
            const m = new T3.Mesh(i < 3 ? frontGeo[upper ? 0 : 1] : backGeo, enamel);
            m.scale.set(c.w, c.h, c.d);
            m.position.set(c.x * sx, c.y, c.z);
            m.rotation.y = c.rot * sx;
            m.castShadow = false;
            g.add(m);
          }
        // the gum along the crowns' roots
        const side = crowns.map(c => new T3.Vector3(c.x, c.y + (upper ? 0.5 : -0.5) * c.h, c.z));
        const pts = side.slice().reverse().map(p => new T3.Vector3(-p.x, p.y, p.z)).concat(side);
        const gum = new T3.Mesh(new T3.TubeGeometry(new T3.CatmullRomCurve3(pts), 64, 3.2 * MM * fcT, 6, false), gumMat);
        gum.castShadow = false;
        g.add(gum);
        return g;
      },
      upperT = arch(true),
      lowerT = arch(false),
      tongue = new T3.Mesh(new T3.SphereGeometry(1, 24, 14), wet('#b4545e', 0.5)),
      throat = new T3.Mesh(new T3.SphereGeometry(1, 20, 12), new T3.MeshStandardMaterial({ color: 0x1c0708, roughness: 0.75 })),
      jaw = new T3.Group();
    tongue.scale.set(21 * MM * fcT, 6.5 * MM, 26 * MM * fcT);
    tongue.position.set(0, MOUTH.y - 9.5 * MM, hZ(-24));
    throat.scale.set(17 * MM, 15 * MM, 16 * MM);
    throat.position.set(0, MOUTH.y - 4 * MM, hZ(-30));
    for (const m of [tongue, throat]) m.castShadow = false;
    jaw.position.set(JAW[0], JAW[1], JAW[2]);
    for (const m of [lowerT, tongue]) {
      m.position.y -= JAW[1];
      m.position.z -= JAW[2];
      jaw.add(m);
    }
    hg.add(upperT, jaw, throat);
    // the drivers
    const lips = !!o.lips && R.kinetic && S && S.words ? R.kinetic.mouthOf(S) : null,
      acting = actingOf(o, S, seed),
      poses = acting.poses,
      rig = { mouth: lips, words: S && S.words, poses, emotions: acting.emotions, gestures: acting.gestures, listen: acting.listen, flinch: acting.flinch, face: o.face, seed: seed + 3, blink: o.blink !== false, micro: o.micro !== false },
      gaze = eyeDriver(o, seed, S);
    root.userData.rig = rig;
    return {
      root,
      head: { node: hg, at: [0, 1.0, 0.1], span: headSpan(sp) }, // in hg's units: where the face is, and the head's height
      update(t, env) {
        const F = faceAt(rig, t),
          W = F.weights,
          inf = head.morphTargetInfluences;
        MORPHS.forEach((n, i) => (inf[i] = W[n] || 0));
        lids.forEach((l, i) => {
          const b = i === 0 ? W.blinkL || 0 : W.blinkR || 0,
            sq = W.squint || 0;
          l.up.rotation.x = b * 0.82 - (W.browUp || 0) * 0.1 + sq * 0.1;
          l.lo.rotation.x = -sq * 0.14 - b * 0.03;
        });
        jaw.rotation.x = 0.3 * (W.jawOpen || 0);
        upperT.visible = lowerT.visible = tongue.visible = (W.jawOpen || 0) + (W.mouthTeeth || 0) + (W.mouthWide || 0) > 0.02;
        // idle: breathing, weight from foot to foot, the head's small life (larger while talking), the expression's tilt
        const I = idleAt(t, seed, F.talking, F.inhale),
          br = I.br;
        body.scale.set(1 + br * 0.004, 1 + br * 0.002, 1 + br * 0.007);
        root.rotation.z = I.weight * 0.012;
        root.position.x = I.weight * 0.016;
        const nz = R.noise,
          live = 1 + F.talking * 1.6,
          wob = (k, sp2) => (nz ? (nz.n1(t * sp2, seed + k) - 0.5) * 2 : Math.sin(t * sp2 + k));
        pivot.rotation.set(F.head.nod + wob(1, 0.35) * 0.025 * live + (W.jawOpen || 0) * 0.03, F.head.turn + wob(2, 0.22) * 0.05, F.head.tilt + wob(3, 0.27) * 0.02 * live);
        // the eyes: the gaze, its saccades, the pupils (eyeDriver)
        if (env && env.cam) {
          root.updateWorldMatrix(true, true);
          gaze(eyes, t, env);
        }
      },
    };
  }

  // ── the MakeHuman cast: the CC0 base mesh (assets/makehuman/human.glb, made by tools/makehuman.py) ─────────────
  // The four people are MakeHuman's hm08 mesh: its own topology and UVs, its helpers (tights, skirt, eyes, teeth, tongue,
  // lashes), its default skeleton and skin weights. A person's shape is MakeHuman's macro system evaluated here, as
  // MakeHuman's humanmodifier.py does it: every macro target weighs gender × age × ethnicity (× muscle × weight for the
  // universal ones), from the options. The face is the expression units (FACS-like) under the rig's channels; the head,
  // the breath and the weight shift move the skeleton. build.py embeds the asset when a shot names a person.
  const MH_FILE = 'makehuman/human.glb';
  /** Years → MakeHuman's age value 0…1 (1 y → 0, 25 y → 0.5, 90 y → 1), as human.py's setAgeYears. */
  const mhAgeValue = years => (years < 25 ? (clamp(years, 1, 25) - 1) / 48 : 0.5 + (Math.min(years, 90) - 25) / 130);
  /** MakeHuman's three-level split of a 0…1 macro variable: { min, average, max } summing to 1. */
  function mhLevels(x) {
    const max = Math.max(0, x * 2 - 1),
      min = Math.max(0, 1 - x * 2);
    return { min, average: 1 - max - min, max };
  }
  /** The age value → { child, young, old } (human.py's _setAgeVals; the asset has no baby: the youngest shape is 10 years). */
  function mhAges(v) {
    v = clamp(v, 0.1875, 1);
    if (v < 0.5) {
      const young = (v - 0.1875) * 3.2;
      return { child: Math.max(0, Math.min(1, 5.333 * v) - young), young, old: 0 };
    }
    const old = v * 2 - 1;
    return { child: 0, young: 1 - old, old };
  }
  // a skin tone → the ethnic mix of MakeHuman's macro targets [african, asian, caucasian]
  const TONE_ETHNIC = { porcelain: [0, 0.1, 0.9], fair: [0, 0.15, 0.85], light: [0.04, 0.24, 0.72], medium: [0.12, 0.38, 0.5], olive: [0.14, 0.46, 0.4], tan: [0.3, 0.45, 0.25], brown: [0.62, 0.2, 0.18], dark: [0.8, 0.1, 0.1], deep: [0.9, 0.05, 0.05] };
  const ETHNIC = ['african', 'asian', 'caucasian'];
  /** The ethnic mix { african, asian, caucasian } (summing to 1) of options.ethnicity (a name or a mix) or of the tone. */
  function ethnicMix(o, skinHex) {
    let v;
    const e = o && o.ethnicity;
    if (typeof e === 'string' && ETHNIC.includes(e)) v = ETHNIC.map(n => (n === e ? 1 : 0));
    else if (e && typeof e === 'object') v = ETHNIC.map(n => Math.max(0, +e[n] || 0));
    else if (o && typeof o.tone === 'string' && TONE_ETHNIC[o.tone]) v = TONE_ETHNIC[o.tone];
    else {
      // a hex tone: the named tone nearest in lightness
      const lum = c => hexRGB(c).reduce((a, x, i) => a + x * [0.299, 0.587, 0.114][i], 0),
        L = lum(skinHex);
      let best = 'medium';
      for (const n in TONE_ETHNIC) if (Math.abs(lum(TONES[n]) - L) < Math.abs(lum(TONES[best]) - L)) best = n;
      v = TONE_ETHNIC[best];
    }
    const s = v.reduce((a, b) => a + b, 0) || 1;
    return Object.fromEntries(ETHNIC.map((n, i) => [n, v[i] / s]));
  }
  /** A cast person's MakeHuman macro variables: { gender (1 male), age (0…1), ethnic, weight, muscle } from humanSpec + options. Pure. */
  function mhMacro(kind, o = {}) {
    const sp = humanSpec(kind, o),
      b = sp.build;
    return {
      gender: 1 - sp.sex,
      age: mhAgeValue(sp.age),
      ethnic: ethnicMix(o, sp.skin),
      weight: clamp(0.5 + (b - 0.45) * 1.2),
      muscle: typeof o.muscle === 'number' ? clamp(o.muscle) : sp.sex < 0.5 && !sp.child ? 0.56 : 0.5,
    };
  }
  /**
   * The weight of every target of the asset for macro variables m (targets: asset.extras.reely.targets, in order):
   * {ethnic}-{gender}-{age} weighs ethnic × gender × age; universal-{gender}-{age}-{muscle}-{weight} weighs gender × age ×
   * muscle × weight (humanmodifier.py's getTargetWeights). A muscle × weight corner the asset does not carry (both off
   * average) is approximated by its muscle target plus its weight target. Expression units weigh 0. Pure.
   */
  function macroWeights(targets, m) {
    const G = { male: m.gender, female: 1 - m.gender },
      A = mhAges(m.age),
      M = mhLevels(m.muscle),
      W = mhLevels(m.weight),
      have = new Set(targets.map(t => t.name)),
      out = new Array(targets.length).fill(0),
      at = new Map(targets.map((t, i) => [t.name, i]));
    const add = (name, w) => {
      if (w > 0 && at.has(name)) out[at.get(name)] += w;
    };
    for (const g of ['female', 'male'])
      for (const a of ['child', 'young', 'old']) {
        const ga = G[g] * A[a];
        if (!(ga > 0)) continue;
        for (const e of ETHNIC) add(`${e}-${g}-${a}`, ga * (m.ethnic[e] || 0));
        for (const mk of ['min', 'average', 'max'])
          for (const wk of ['min', 'average', 'max']) {
            const w = ga * M[mk] * W[wk];
            if (!(w > 0) || (mk === 'average' && wk === 'average')) continue;
            const name = `universal-${g}-${a}-${mk}muscle-${wk}weight`;
            if (have.has(name)) add(name, w);
            else if (mk !== 'average' && wk !== 'average') {
              add(`universal-${g}-${a}-${mk}muscle-averageweight`, w);
              add(`universal-${g}-${a}-averagemuscle-${wk}weight`, w);
            }
          }
      }
    return out;
  }
  // the rig's channels → MakeHuman's expression units ('expr-<unit>') and how much of each
  const MH_UNITS = {
    jawOpen: [['mouth-open', 0.85]], // the jaw: mouth-open carries the chin, the lower teeth and the tongue
    mouthClose: [['mouth-compression', 0.9]],
    mouthWide: [['mouth-retraction', 0.75], ['mouth-corner-puller', 0.25]],
    mouthRound: [['mouth-pursing', 0.7], ['mouth-protusion', 0.55]],
    mouthFV: [['mouth-upward-retraction', 0.55], ['mouth-compression', 0.3]],
    mouthTeeth: [['mouth-part-later', 0.6], ['mouth-retraction', 0.35]],
    smile: [['mouth-corner-puller', 0.75], ['mouth-elevation', 0.35]],
    browUp: [['eyebrows-left-up', 0.8], ['eyebrows-right-up', 0.8], ['eyebrows-left-inner-up', 0.3], ['eyebrows-right-inner-up', 0.3]],
    browDown: [['eyebrows-left-down', 0.85], ['eyebrows-right-down', 0.85]],
    squint: [['eye-left-slit', 0.7], ['eye-right-slit', 0.7]],
    blinkL: [['eye-left-closure', 1]],
    blinkR: [['eye-right-closure', 1]],
    browRaise: [['eyebrows-left-up', 0.95], ['eyebrows-left-inner-up', 0.25]], // one brow (stage 14: doubt)
  };
  const MH_USED = [...new Set(Object.values(MH_UNITS).flatMap(l => l.map(u => u[0])))];
  /** Rig weights { channel: 0…1 } → expression unit weights { unit: w } (summed, at most 1). Pure. */
  function mhUnitWeights(W) {
    const out = {};
    for (const ch in MH_UNITS) {
      const w = W[ch] || 0;
      if (w) for (const [u, k] of MH_UNITS[ch]) out[u] = (out[u] || 0) + w * k;
    }
    for (const u in out) out[u] = clamp(out[u]);
    return out;
  }

  // the asset, once: the parsed glTF's primitives as plain arrays (metres), the targets, the bones
  let MHS = null;
  function mhSource() {
    if (MHS) return MHS;
    const g = REAL.gltf && REAL.gltf.parsed && REAL.gltf.parsed[MH_FILE];
    if (!g) return null;
    const meta = g.asset && g.asset.extras && g.asset.extras.reely;
    if (!meta || !/^reely-makehuman\//.test(meta.format || '')) throw new Error(`${MH_FILE}: not a tools/makehuman.py asset (no asset.extras.reely)`);
    const Q = meta.quant,
      meshes = [];
    g.scene.traverse(n => n.isMesh && meshes.push(n));
    const parts = {};
    meta.parts.forEach((name, pi) => {
      const m = meshes.find(x => x.geometry.userData && x.geometry.userData.name === name) || meshes[pi],
        geo = m.geometry,
        P = geo.attributes.position,
        n = P.count,
        pos = new Float32Array(n * 3),
        uv = new Float32Array(n * 2),
        si = new Uint16Array(n * 4),
        sw = new Float32Array(n * 4),
        UV = geo.attributes.uv,
        J = geo.attributes.skinIndex,
        Wt = geo.attributes.skinWeight;
      for (let i = 0; i < n; i++) {
        pos[i * 3] = P.getX(i) * Q;
        pos[i * 3 + 1] = P.getY(i) * Q;
        pos[i * 3 + 2] = P.getZ(i) * Q;
        if (UV) (uv[i * 2] = UV.getX(i)), (uv[i * 2 + 1] = UV.getY(i));
        for (let k = 0; k < 4; k++) {
          si[i * 4 + k] = J ? J.getComponent(i, k) : 0;
          sw[i * 4 + k] = Wt ? Wt.getComponent(i, k) : k === 0 ? 1 : 0;
        }
      }
      const morph = (geo.morphAttributes.position || []).map(a => {
        const arr = a.array;
        for (let j = 0; j < arr.length; j++) if (arr[j]) return arr; // the dense Int16 deltas (0.1 mm)
        return null; // this target does not touch this part
      });
      parts[name] = { name, n, pos, uv, si, sw, index: geo.index.array, morph };
    });
    MHS = { meta, Q, parts, targets: meta.targets, bones: meta.bones, names: meta.parts };
    return MHS;
  }
  /** Normals of a triangle mesh (area-weighted, per vertex). */
  function mhNormals(pos, index, out) {
    const nr = out || new Float32Array(pos.length);
    nr.fill(0);
    for (let t = 0; t < index.length; t += 3) {
      const a = index[t] * 3, b = index[t + 1] * 3, c = index[t + 2] * 3; // prettier-ignore
      const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2]; // prettier-ignore
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; // prettier-ignore
      for (const v of [a, b, c]) (nr[v] += nx), (nr[v + 1] += ny), (nr[v + 2] += nz);
    }
    for (let i = 0; i < nr.length; i += 3) {
      const l = Math.hypot(nr[i], nr[i + 1], nr[i + 2]) || 1;
      nr[i] /= l;
      nr[i + 1] /= l;
      nr[i + 2] /= l;
    }
    return nr;
  }
  /** The normals of the body across its UV seams: vertices at one place share one normal. */
  function mhSmoothSeams(pos, nr) {
    const key = i => `${Math.round(pos[i * 3] * 1e5)},${Math.round(pos[i * 3 + 1] * 1e5)},${Math.round(pos[i * 3 + 2] * 1e5)}`,
      groups = new Map();
    for (let i = 0; i < pos.length / 3; i++) {
      const k = key(i);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(i);
    }
    for (const l of groups.values()) {
      if (l.length < 2) continue;
      let x = 0, y = 0, z = 0; // prettier-ignore
      for (const i of l) (x += nr[i * 3]), (y += nr[i * 3 + 1]), (z += nr[i * 3 + 2]);
      const len = Math.hypot(x, y, z) || 1;
      for (const i of l) (nr[i * 3] = x / len), (nr[i * 3 + 1] = y / len), (nr[i * 3 + 2] = z / len);
    }
    return nr;
  }
  const mhShapes = new Map();
  /** A person's shape: every part's positions with the macro targets applied (metres, MakeHuman's frame), the joints. */
  function mhShape(src, m) {
    const key = JSON.stringify(m);
    if (mhShapes.has(key)) return mhShapes.get(key);
    const w = macroWeights(src.targets, m),
      parts = {};
    for (const name of src.names) {
      const p = src.parts[name],
        pos = Float32Array.from(p.pos);
      w.forEach((wi, ti) => {
        const d = p.morph[ti];
        if (!wi || !d) return;
        const k = wi * src.Q;
        for (let j = 0; j < pos.length; j++) if (d[j]) pos[j] += d[j] * k;
      });
      parts[name] = pos;
    }
    // a joint: the weighted mix of the skin vertices near it, plus its offset (tools/makehuman.py's joint_anchor)
    const at = a => {
      const v = a.off.slice();
      for (const [pi, i, w] of a.v) for (let k = 0; k < 3; k++) v[k] += parts[src.names[pi]][i * 3 + k] * w;
      return v;
    };
    const joints = src.bones.map(b => ({ name: b.name, parent: b.parent, head: at(b.head), tail: at(b.tail) }));
    const out = { parts, joints, byName: Object.fromEntries(joints.map((j, i) => [j.name, i])) };
    mhShapes.set(key, out);
    return out;
  }
  /** The centre and radius of a part (an eye). */
  function mhSphere(pos) {
    const n = pos.length / 3,
      c = [0, 0, 0];
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) c[k] += pos[i * 3 + k] / n;
    let r = 0;
    for (let i = 0; i < n; i++) r += Math.hypot(pos[i * 3] - c[0], pos[i * 3 + 1] - c[1], pos[i * 3 + 2] - c[2]) / n;
    return { c, r };
  }
  /** How much of each vertex's skin belongs to bones whose names match `re` (0…1). */
  function mhBoneShare(src, part, re) {
    const p = src.parts[part],
      hit = src.bones.map(b => re.test(b.name)),
      out = new Float32Array(p.n);
    for (let i = 0; i < p.n; i++) for (let k = 0; k < 4; k++) if (hit[p.si[i * 4 + k]]) out[i] += p.sw[i * 4 + k];
    return out;
  }
  /** A sub-mesh of a part: the triangles whose three vertices pass keep(i) → { pos, index } in `xf`'s frame. */
  function mhSubMesh(pos, index, keep, xf) {
    const map = new Map(),
      P = [],
      I = [];
    for (let t = 0; t < index.length; t += 3) {
      const a = index[t], b = index[t + 1], c = index[t + 2]; // prettier-ignore
      if (!keep(a) || !keep(b) || !keep(c)) continue;
      for (const v of [a, b, c]) {
        if (!map.has(v)) {
          map.set(v, P.length / 3);
          P.push(...xf([pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]]));
        }
        I.push(map.get(v));
      }
    }
    return { pos: new Float32Array(P), index: I };
  }

  /** A human on the MakeHuman base mesh: { root, update, head } — see the header of this section. */
  function buildMakeHuman(kind, ctx) {
    const { T3, mat, o, rng, S } = ctx,
      src = mhSource(),
      sp = humanSpec(kind, o),
      macro = mhMacro(kind, o),
      shape = mhShape(src, macro),
      J = shape.joints,
      jn = n => J[shape.byName[n]],
      strands = strandsOn(ctx),
      seed = (ctx.idleSeed = Math.floor(rng() * 1e5)),
      root = new T3.Group(),
      rig = new T3.Group(); // MakeHuman's frame (metres, y up, facing +z); root scales it to the person's height
    // ── the skeleton, its joints where this shape puts them (bones carry no rotation: the world's frame)
    const bones = J.map(j => {
      const b = new T3.Bone();
      b.name = j.name;
      return b;
    });
    J.forEach((j, i) => {
      const par = j.parent >= 0 ? J[j.parent].head : [0, 0, 0];
      bones[i].position.set(j.head[0] - par[0], j.head[1] - par[1], j.head[2] - par[2]);
      if (j.parent >= 0) bones[j.parent].add(bones[i]);
      else rig.add(bones[i]);
    });
    rig.updateMatrixWorld(true);
    const skeleton = new T3.Skeleton(bones),
      bone = n => bones[shape.byName[n]],
      headJ = jn('head').head,
      local = (p, of = headJ) => [p[0] - of[0], p[1] - of[1], p[2] - of[2]];
    // ── colours and materials
    const tone = new T3.Color(sp.skin),
      lipC = new T3.Color(mixHex(sp.skin, '#9a4646', 0.38)),
      cheekC = new T3.Color(mixHex(sp.skin, '#c4574a', 0.12)),
      skinMat = skinOf(ctx, { tone: sp.skin, age: sp.age, oil: o.oil, freckles: o.freckles, vertexColors: true, sss: 0.32, bump: 0.0012, name: 'skin', maps: 'makehuman', detail: o.detail != null ? o.detail : Math.min(1, Math.max(0.3, 0.3 + (sp.age - 15) / 50)) }),  // the scan is a man in his forties: younger skin wears less of it
      maps = (REAL.gltf.parsed[MH_FILE] || {}).maps || {};
    let bodyMat = skinMat;
    if (maps.albedo || maps.normal || maps.roughness) {
      // the scan's detail maps (assets/makehuman/skin_*.jpg, baked on MakeHuman's UVs): a copy of the skin material carries them
      bodyMat = skinMat.clone();
      bodyMat.onBeforeCompile = skinMat.onBeforeCompile;
      bodyMat.customProgramCacheKey = () => (skinMat.customProgramCacheKey ? skinMat.customProgramCacheKey() : '') + ':mh-maps';
      bodyMat.userData = Object.assign({}, skinMat.userData);
      if (maps.albedo) bodyMat.map = maps.albedo;
      if (maps.normal) bodyMat.normalMap = maps.normal;
      if (maps.roughness) bodyMat.roughnessMap = maps.roughness;
    }
    // ── the meshes: every part skinned to the one skeleton
    const meshes = {};
    const skinned = (name, pos, material, extra) => {
      const p = src.parts[name],
        g = new T3.BufferGeometry();
      g.setAttribute('position', new T3.BufferAttribute(pos, 3));
      const nr = mhNormals(pos, p.index);
      if (name === 'body') mhSmoothSeams(pos, nr);
      g.setAttribute('normal', new T3.BufferAttribute(nr, 3));
      g.setAttribute('uv', new T3.BufferAttribute(p.uv, 2));
      g.setAttribute('skinIndex', new T3.BufferAttribute(p.si, 4));
      g.setAttribute('skinWeight', new T3.BufferAttribute(p.sw, 4));
      g.setIndex(new T3.BufferAttribute(extra && extra.index ? extra.index : p.index, 1));
      if (extra && extra.color) g.setAttribute('color', new T3.BufferAttribute(extra.color, 3));
      if (extra && extra.groups) for (const gr of extra.groups) g.addGroup(gr[0], gr[1], gr[2]);
      // the expression units this part has, as relative morph targets (positions and the normals they turn)
      const units = [],
        mp = [],
        mn = [];
      src.targets.forEach((t, ti) => {
        const u = t.expression,
          d = p.morph[ti];
        if (!u || !d || !MH_USED.includes(u)) return;
        const dp = new Float32Array(pos.length);
        for (let j = 0; j < dp.length; j++) dp[j] = d[j] * src.Q;
        const moved = Float32Array.from(pos);
        for (let j = 0; j < dp.length; j++) moved[j] += dp[j];
        const n2 = mhNormals(moved, p.index);
        if (name === 'body') mhSmoothSeams(moved, n2);
        for (let j = 0; j < n2.length; j++) n2[j] -= nr[j];
        units.push(u);
        mp.push(new T3.BufferAttribute(dp, 3));
        mn.push(new T3.BufferAttribute(n2, 3));
      });
      if (units.length) {
        g.morphAttributes.position = mp;
        g.morphAttributes.normal = mn;
        g.morphTargetsRelative = true;
      }
      g.computeBoundingSphere();
      g.boundingSphere.radius *= 1.3; // the pose moves the arms out of the bind pose's sphere
      const m = new T3.SkinnedMesh(g, material);
      m.name = 'mh-' + name;
      m.castShadow = m.receiveShadow = true;
      if (units.length) {
        m.morphTargetInfluences = new Array(units.length).fill(0);
        m.morphTargetDictionary = Object.fromEntries(units.map((u, i) => [u, i]));
      }
      m.frustumCulled = false;
      rig.add(m);
      m.bind(skeleton, m.matrixWorld);
      meshes[(extra && extra.key) || name] = m;
      return m;
    };
    // the skin: the tone, the lips (the oris muscles' share of a vertex), a little blood in the cheeks
    const B = shape.parts.body,
      nb = B.length / 3,
      lips = mhBoneShare(src, 'body', /^oris/),
      cheeks = mhBoneShare(src, 'body', /^(levator0[56]|risorius0[23])/),
      col = new Float32Array(nb * 3);
    for (let i = 0; i < nb; i++) {
      const l = sm(0.35, 0.75, lips[i]),
        ch = sm(0.2, 0.7, cheeks[i]) * 0.6,
        c = tone.clone().lerp(cheekC, ch).lerp(lipC, l);
      col.set([c.r, c.g, c.b], i * 3);
    }
    skinned('body', B, bodyMat, { color: col });
    // clothes: the tights helper as the top, the trousers and the shoes (by height on the body: the waist, the ankles),
    // the skirt helper as a dress's or a coat's skirt; pushed 4 mm out along their normals so the skin never shows through
    const of = sp.outfit,
      waistY = (jn('pelvis.L').head[1] + jn('spine05').head[1]) / 2 + 0.02,
      ankleY = jn('foot.L').head[1] + 0.012,
      inflate = (name, mm) => {
        const p = Float32Array.from(shape.parts[name]),
          nr = mhNormals(p, src.parts[name].index);
        for (let j = 0; j < p.length; j++) p[j] += nr[j] * mm * 0.001;
        return p;
      };
    {
      const tp = inflate('tights', 4),
        ti = src.parts.tights.index,
        arm = mhBoneShare(src, 'tights', /^(lowerarm|wrist|finger|metacarpal)/),
        upper = mhBoneShare(src, 'tights', /^upperarm02/),
        hand = mhBoneShare(src, 'tights', /^(wrist|finger|metacarpal)/),
        region = i => (tp[i * 3 + 1] < ankleY ? 2 : tp[i * 3 + 1] < waistY ? 1 : 0), // 0 top · 1 bottom · 2 shoes
        neck = mhBoneShare(src, 'tights', /^(neck|head)/),
        nk = jn('neck01').head,
        // the neckline about the neck's base: a collar for a shirt or a coat, a crew neck for a tee, a scoop for a dress
        [nb0, scoop] = of.dress ? [-0.035, 0.09] : of.coat ? [0.01, 0.05] : of.sleeves === 'short' ? [-0.025, 0.04] : [-0.02, 0.035],
        neckAt = (x, z) => nk[1] + nb0 - (z > nk[2] ? scoop * Math.max(0, 1 - Math.abs(x) / 0.13) : 0),
        drop = i => hand[i] > 0.3 || neck[i] > 0.55 || tp[i * 3 + 1] > neckAt(tp[i * 3], tp[i * 3 + 2]) || (of.sleeves === 'short' && (arm[i] > 0.3 || upper[i] > 0.6)) || (of.dress && region(i) === 1),
        lists = [[], [], []];
      for (let t = 0; t < ti.length; t += 3) {
        const a = ti[t], b = ti[t + 1], c = ti[t + 2]; // prettier-ignore
        if (drop(a) || drop(b) || drop(c)) continue;
        const r = Math.round((region(a) + region(b) + region(c)) / 3);
        lists[r].push(a, b, c);
      }
      // one mesh per cloth (the renderer reads one material per mesh), sharing the inflated positions
      const topKind = of.coat ? 'knit' : of.sleeves === 'short' && !of.dress ? 'knit' : 'cloth',
        mats = [mat(topKind, { color: of.top }), mat('cloth', { color: of.bottom || of.top }), mat('leather', { color: of.shoes || '#1d1a18' })];
      lists.forEach((l, r) => l.length && skinned('tights', tp, mats[r], { index: new Uint32Array(l), key: 'tights' + r }));
    }
    if (of.dress || of.coat) skinned('skirt', inflate('skirt', 7), mat(of.coat ? 'knit' : 'cloth', { color: of.top }));
    // the mouth: the teeth and the tongue are MakeHuman's helpers (mouth-open carries the lower ones)
    const wet = (color, sss) => mat('wet', { color, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05, vary: 0, bump: 0, sss: sss || 0, sssCol: '#ff5040' });
    skinned('teeth.upper', shape.parts['teeth.upper'], REAL.mat('plastic', { color: sp.age > 60 ? '#d9cdb2' : '#ece6d6', roughness: 0.3 }));
    skinned('teeth.lower', shape.parts['teeth.lower'], REAL.mat('plastic', { color: sp.age > 60 ? '#d9cdb2' : '#ece6d6', roughness: 0.3 }));
    skinned('tongue', shape.parts.tongue, wet('#b4545e', 0.5));
    // lashes: the eyelash helpers, dark and thin (they close with the lids: eye-*-closure moves them)
    const lashCol = mixHex(sp.hair.color, '#000000', 0.65);
    if (o.lashMesh) for (const n of ['lashes.L', 'lashes.R']) skinned(n, shape.parts[n], new T3.MeshStandardMaterial({ color: lashCol, roughness: 0.6, side: T3.DoubleSide }));
    // ── the head's attachments ride the head bone: eyes, hair, brows, the frame's anchor
    const headBone = bone('head'),
      onHead = new T3.Group();
    headBone.add(onHead);
    const eyes = [];
    for (const side of ['L', 'R']) {
      const s = mhSphere(shape.parts['eye.' + side]),
        e = REAL.eyeball(T3, mat, s.r * 0.97, sp.eyes, seed + (side === 'L' ? 0 : 1), { glint: 0.07, shaped: true });
      e.position.set(...local(s.c));
      onHead.add(e);
      eyes.push(e);
    }
    const eyeC = [0, local(mhSphere(shape.parts['eye.L']).c)[1], local(mhSphere(shape.parts['eye.L']).c)[2]];
    // the head's landmarks (head-bone frame, metres)
    const bodyL = [];
    for (let i = 0; i < nb; i++) bodyL.push(local([B[i * 3], B[i * 3 + 1], B[i * 3 + 2]]));
    const headShare = mhBoneShare(src, 'body', /^(head|jaw|special0|oris|levator|risorius|temporalis|oculi|orbicularis|tongue|eye)/),
      topY = Math.max(...bodyL.map(p => p[1])),
      chinY = Math.min(...bodyL.filter((p, i) => headShare[i] > 0.5 && Math.abs(p[0]) < 0.015 && p[2] > eyeC[2] - 0.03).map(p => p[1])),
      mouthY = local(jn('special04').head)[1],
      F = MM * 1000; // metres → face units (the groom's scale: a skull ≈ 0.6)
    // the scalp: above the hairline in front, down to the nape behind, not on the ears (head-bone frame, metres)
    const browY = eyeC[1] + 0.022,
      earZ = eyeC[2] - 0.085,
      hairline = browY + (sp.sex > 0.5 ? 0.052 : 0.048) - (sp.age > 50 && sp.sex < 0.5 ? 0.012 : 0),
      scalpAt = (x, y, z) => {
        const front = sm(earZ - 0.01, earZ + 0.03, z),
          line = lerp(mouthY + 0.02, hairline - Math.min(0.025, Math.abs(x) * 0.25), front),
          ear = Math.abs(x) > 0.055 && y < eyeC[1] + 0.02 && y > eyeC[1] - 0.05 && z > earZ - 0.04 && z < earZ + 0.035 ? 0 : 1;
        return sm(line, line + 0.008, y) * ear;
      };
    const grow = (name, keep, spec, side) => {
      const sub = mhSubMesh(B, src.parts.body.index, keep, p => local(p).map(v => v * F));
      if (!sub.index.length) return null;
      const g = new T3.BufferGeometry();
      g.setAttribute('position', new T3.BufferAttribute(sub.pos, 3));
      g.setIndex(sub.index);
      g.computeVertexNormals();
      const base = new T3.Mesh(g, skinMat),
        grp = new T3.Group();
      grp.scale.setScalar(1 / F);
      const hm = ctx.hair(base, spec);
      if (!hm) return null;
      grp.add(hm);
      grp.name = name;
      grp.userData.side = side;
      onHead.add(grp);
      return grp;
    };
    const hairStyle = GROOM[sp.hair.style] || 'short';
    if (strands && hairStyle !== 'bald') {
      // the cranium as an ellipsoid: its width and depth in a band above the ears, its height from the crown down past the eyes
      const band = bodyL.filter((p, i) => headShare[i] > 0.5 && p[1] > eyeC[1] + 0.02 && p[1] < eyeC[1] + 0.06),
        lo = [0, 2].map(k => Math.min(...band.map(p => p[k]))),
        hi = [0, 2].map(k => Math.max(...band.map(p => p[k]))),
        ry = (topY - (eyeC[1] - 0.035)) / 2,
        skullC = [((lo[0] + hi[0]) / 2) * F, (topY - ry) * F, ((lo[1] + hi[1]) / 2) * F],
        skullR = [((hi[0] - lo[0]) / 2) * F * 1.02, ry * F * 1.02, ((hi[1] - lo[1]) / 2) * F * 1.02],
        neck = local(jn('neck02').head).map(v => v * F),
        chest = local(jn('spine01').head).map(v => v * F),
        hb = REAL.hair.spec({ style: hairStyle });
      grow(
        'hair',
        i => headShare[i] > 0.5 && bodyL[i][1] > mouthY - 0.01,
        {
          style: hairStyle,
          color: sp.hair.color,
          length: hb.length * sp.hair.length,
          curl: sp.hair.curl ? Math.max(hb.curl, sp.hair.curl) : hb.curl,
          seed: o.seed != null && isFinite(+o.seed) ? (Math.abs(Math.floor(+o.seed)) % 9973) + 7 : 7, // a seeded person grows their own hair
          ...Object.fromEntries(['flyaway', 'patchy', 'strandVar', 'shiftVar'].filter(k => sp.hair[k] != null).map(k => [k, sp.hair[k]])),
          region: (x, y, z) => scalpAt(x / F, y / F, z / F),
          collide: [{ at: skullC, r: skullR }, { at: [neck[0], neck[1], neck[2]], r: [0.2, 0.3, 0.22] }, { at: [chest[0], chest[1] + 0.05, chest[2] - 0.05], r: [0.62, 0.22, 0.3] }],
          center: [skullC[0], skullC[1] + skullR[1] * 0.2, skullC[2]],
          bunAt: [0, skullC[1] + skullR[1] * 0.75, skullC[2] - skullR[2] * 0.95],
        },
      );
    }
    // brows: grown where MakeHuman's eyebrow units move the skin; each rides its brow's units (a translation per frame)
    const browOf = side => {
      const set = new Float32Array(nb),
        ti = src.targets.map((t, i) => [t, i]).filter(([t]) => t.expression && new RegExp(`^eyebrows-${side}-`).test(t.expression));
      for (const [, i] of ti) {
        const d = src.parts.body.morph[i];
        if (d) for (let v = 0; v < nb; v++) if (Math.hypot(d[v * 3], d[v * 3 + 1], d[v * 3 + 2]) > 20) set[v] = 1; // > 2 mm
      }
      // the mean delta of each of this side's units over the brow (metres): the groom's offset at weight 1
      const mean = {};
      for (const [t, i] of ti) {
        const d = src.parts.body.morph[i],
          acc = [0, 0, 0];
        let n = 0;
        if (d) for (let v = 0; v < nb; v++) if (set[v]) (acc[0] += d[v * 3]), (acc[1] += d[v * 3 + 1]), (acc[2] += d[v * 3 + 2]), n++;
        mean[t.expression] = acc.map(x => (x / Math.max(1, n)) * src.Q);
      }
      return { set, mean };
    };
    const brows = [];
    if (strands) {
      const browCol = mixHex(sp.hair.color, '#2a201a', 0.3);
      for (const side of ['left', 'right']) {
        const bo = browOf(side),
          // the brow proper: the upper rim of the orbit, not the whole moving patch
          keep = i => bo.set[i] > 0 && bodyL[i][1] > eyeC[1] + 0.008 && bodyL[i][1] < eyeC[1] + 0.03,
          grp = grow('brow-' + side, keep, { style: 'brow', color: browCol, seed: side === 'left' ? 21 : 22, swing: 0, comb: p => [Math.sign(p[0]), 0.3, 0], lift: 0.08, children: 6 }, side);
        if (grp) brows.push({ grp, mean: bo.mean });
      }
      if (sp.beard > 0.3) {
        const noseY = mouthY + 0.025;
        grow('stubble', i => headShare[i] > 0.4 && bodyL[i][2] > earZ + 0.02 && bodyL[i][1] < noseY && bodyL[i][1] > chinY - 0.03 && lips[i] < 0.25, { style: 'stubble', color: browColOf(sp), seed: 23, swing: 0 });
      }
    }
    // the frame's anchor: the face (between the eyes and the mouth) and the head's height, menton to vertex
    const anchor = new T3.Object3D();
    onHead.add(anchor);
    // the person stands on y = 0 at their height (root scale); MakeHuman's feet are at the body's lowest point
    let minY = Infinity,
      maxY = -Infinity;
    for (let i = 1; i < B.length; i += 3) (minY = Math.min(minY, B[i])), (maxY = Math.max(maxY, B[i]));
    const k = sp.H / (maxY - minY);
    rig.position.y = -minY;
    root.scale.setScalar(k);
    root.add(rig);
    // ── the rest pose: arms down from MakeHuman's A pose, elbows a little bent, hands relaxed
    const Qa = new T3.Quaternion(),
      rest = new Map();
    const aim = (name, toName, want) => {
      const a = jn(name).head,
        b = jn(toName).head,
        cur = new T3.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
      rest.set(name, new T3.Quaternion().setFromUnitVectors(cur, new T3.Vector3(...want).normalize()));
    };
    for (const [s, sx] of [['L', 1], ['R', -1]]) {
      aim(`upperarm01.${s}`, `lowerarm01.${s}`, [sx * 0.16, -1, -0.02]);
      rest.set(`lowerarm01.${s}`, new T3.Quaternion().setFromEuler(new T3.Euler(-0.22, 0, 0)));
      rest.set(`wrist.${s}`, new T3.Quaternion().setFromEuler(new T3.Euler(0, sx * 0.25, 0)));
      for (const f of [2, 3, 4, 5]) for (const seg of [1, 2, 3]) rest.set(`finger${f}-${seg}.${s}`, new T3.Quaternion().setFromEuler(new T3.Euler(seg === 1 ? 0.25 : 0.32, 0, 0)));
    }
    const restOf = n => rest.get(n) || null;
    // ── the face's drivers (the rig of this file: visemes, blinks, act, held keys)
    const lipsTrack = !!o.lips && R.kinetic && S && S.words ? R.kinetic.mouthOf(S) : null,
      acting = actingOf(o, S, seed),
      poses = acting.poses,
      face = { mouth: lipsTrack, words: S && S.words, poses, emotions: acting.emotions, gestures: acting.gestures, listen: acting.listen, flinch: acting.flinch, face: o.face, seed: seed + 3, blink: o.blink !== false, micro: o.micro !== false },
      gaze = eyeDriver(o, seed, S),
      morphed = Object.values(meshes).filter(m => m.morphTargetDictionary),
      E = new T3.Euler(),
      Qt = new T3.Quaternion(),
      pose = (name, x, y, z) => {
        const b = bone(name);
        if (!b) return;
        E.set(x, y, z);
        Qt.setFromEuler(E);
        const r = restOf(name);
        if (r) b.quaternion.copy(r).premultiply(Qt);
        else b.quaternion.copy(Qt);
      };
    root.userData.rig = face;
    root.userData.makehuman = { macro, height: sp.H, scale: k };
    root.userData.body = { hips: bone('root'), chest: bone('spine01'), shoulders: [bone('upperarm01.L'), bone('upperarm01.R')], hands: ['L', 'R'].map(s => ['wrist', 'finger3-1', 'finger3-2', 'finger3-3'].map(n => bone(n + '.' + s))) };
    const headSpanM = topY - chinY;
    anchor.position.set(0, (eyeC[1] + mouthY) / 2 - 0.005, eyeC[2]);
    return {
      root,
      head: { node: anchor, at: [0, 0, 0], span: headSpanM },
      update(t, env) {
        const F2 = faceAt(face, t),
          W = F2.weights,
          U = mhUnitWeights(W);
        for (const m of morphed) {
          const inf = m.morphTargetInfluences,
            dict = m.morphTargetDictionary;
          for (const u in dict) inf[dict[u]] = U[u] || 0;
        }
        for (const b of brows) {
          const off = [0, 0, 0];
          for (const u in b.mean) for (let q = 0; q < 3; q++) off[q] += (U[u] || 0) * b.mean[u][q];
          b.grp.position.set(off[0], off[1], off[2]);
        }
        // the body's life: the breath (chest and shoulders), the weight from foot to foot, the head (more while talking)
        const I = idleAt(t, seed, F2.talking, F2.inhale),
          br = I.br,
          w = I.weight,
          nz = R.noise,
          live = 1 + F2.talking * 1.6,
          wob = (q, s2) => (nz ? (nz.n1(t * s2, seed + q) - 0.5) * 2 : Math.sin(t * s2 + q));
        // the stance (idleAt): the hips over the standing leg, the free knee eased, the spine bending back above
        pose('root', 0, 0, w * 0.026);
        for (const [s, sx] of [['L', 1], ['R', -1]]) {
          const free = Math.max(0, -sx * w);
          pose(`upperleg01.${s}`, -free * 0.035, 0, -w * 0.026);
          pose(`lowerleg01.${s}`, free * 0.06, 0, 0);
        }
        bone('root').position.x = J[shape.byName.root].head[0] + w * 0.016;
        pose('spine03', -br * 0.009, 0, -w * 0.016);
        pose('spine01', -br * 0.013, 0, -w * 0.008);
        for (const [s, sx, i] of [['L', 1, 0], ['R', -1, 1]]) {
          pose(`clavicle.${s}`, I.shoulder[i] * 0.012, 0, sx * (br * 0.028 + I.shoulder[i] * 0.012));
          pose(`upperarm01.${s}`, 0.02 + br * 0.006 + I.arm[i] * 0.025, 0, sx * (0.012 + w * sx * 0.006));
          pose(`lowerarm01.${s}`, -I.elbow[i] * 0.04, 0, 0);
          pose(`wrist.${s}`, I.wrist[i] * 0.05, I.wrist[i] * 0.08, 0);
          // the fingers keep their relaxed curl (the rest above) and live a little about it
          for (const [f, fi] of [[2, 1], [3, 2], [4, 3], [5, 4]]) {
            const m = I.hand(i, fi);
            for (const seg of [1, 2, 3]) pose(`finger${f}-${seg}.${s}`, m * (seg === 1 ? 1 : 0.7), 0, 0);
          }
        }
        const nod = F2.head.nod + wob(1, 0.35) * 0.025 * live,
          turn = F2.head.turn + wob(2, 0.22) * 0.05,
          tilt = F2.head.tilt + wob(3, 0.27) * 0.02 * live;
        for (const n of ['neck01', 'neck02', 'neck03']) pose(n, nod * 0.2, turn * 0.22, tilt * 0.22);
        pose('head', nod * 0.4, turn * 0.34, tilt * 0.34);
        // the eyes: the gaze, its saccades, the pupils (eyeDriver)
        if (env && env.cam) {
          root.updateWorldMatrix(true, true);
          gaze(eyes, t, env);
        }
      },
    };
  }
  const browColOf = sp => mixHex(sp.hair.color, '#2a201a', 0.3);

  // ── the Vitruvian cast (tools/vitruvian.py → assets/vitruvian/<member>.glb + the shared skin atlas) ──────
  const VIT_MEMBERS = ['man', 'woman', 'elder', 'child'];
  const vitFile = kind => 'vitruvian/' + kind + '.glb';
  const PATTERN_TEX = new Map();
  /** A fabric's pattern as a repeating texture (garmentPattern on a 256-px tile), cached by its recipe. */
  function patternTex(T3, pattern, base, accent, rep) {
    const key = [pattern, base, accent, rep].join(':');
    let t = PATTERN_TEX.get(key);
    if (t) return t;
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    garmentPattern(c.getContext('2d'), 256, pattern, base, accent, 7);
    t = new T3.CanvasTexture(c);
    t.name = 'fabric:' + key;
    t.wrapS = t.wrapT = T3.RepeatWrapping;
    t.repeat.set(rep, rep);
    if (T3.SRGBColorSpace) t.colorSpace = T3.SRGBColorSpace;
    t.anisotropy = 4;
    PATTERN_TEX.set(key, t);
    return t;
  }
  const VIT_MAPS = 'vitruvian/maps';
  /** The rig's channels → the ARKit / viseme blendshapes of a Vitruvian GLB, with their weights. */
  const VIT_RIG = {
    jawOpen: { jawOpen: 0.75, viseme_aa: 0.25 },
    mouthClose: { viseme_PP: 0.9 },
    mouthWide: { viseme_E: 0.55, mouthStretchLeft: 0.25, mouthStretchRight: 0.25 },
    mouthRound: { viseme_O: 0.6, viseme_U: 0.25, mouthFunnel: 0.15 },
    mouthFV: { viseme_FF: 1 },
    mouthTeeth: { viseme_SS: 0.9 },
    smile: { mouthSmileLeft: 0.85, mouthSmileRight: 0.85, cheekSquintLeft: 0.35, cheekSquintRight: 0.35, eyeSquintLeft: 0.15, eyeSquintRight: 0.15 },
    browUp: { browInnerUp: 0.8, browOuterUpLeft: 0.6, browOuterUpRight: 0.6 },
    browDown: { browDownLeft: 0.9, browDownRight: 0.9 },
    squint: { eyeSquintLeft: 0.8, eyeSquintRight: 0.8 },
    blinkL: { eyeBlinkLeft: 1 },
    blinkR: { eyeBlinkRight: 1 },
    browRaise: { browOuterUpLeft: 0.95, browInnerUp: 0.25 }, // one brow (stage 14: doubt)
  };
  /** The rig's weights → the blendshape weights of a Vitruvian GLB { name: 0…1 }. Pure. */
  function vitWeights(W) {
    const out = {};
    for (const ch in VIT_RIG) {
      const w = W[ch] || 0;
      if (!w) continue;
      for (const n in VIT_RIG[ch]) out[n] = (out[n] || 0) + w * VIT_RIG[ch][n];
    }
    for (const n in out) out[n] = clamp(out[n]);
    return out;
  }
  // the two albedos' mean colours (sRGB, measured on skin_light.jpg / skin_dark.jpg); a tone's place between them
  const VIT_LIGHT = '#d9ab93',
    VIT_DARK = '#6b4532';
  const lum = hex => {
    const c = hexRGB(hex);
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  /** A skin colour → how far from Vitruvian's light albedo toward its dark one (0…1), by luminance. Pure. */
  const vitToneMix = hex => clamp((lum(VIT_LIGHT) - lum(hex)) / (lum(VIT_LIGHT) - lum(VIT_DARK)));
  const vitAlbedos = new Map();
  /**
   * The skin's albedo for a tone: Vitruvian's light and dark colour atlases blended linearly by vitToneMix (as the
   * character's own material does), then nudged toward the tone's hue (a third of the way). Cached per tone.
   */
  function vitAlbedo(T3, maps, hex) {
    if (vitAlbedos.has(hex)) return vitAlbedos.get(hex);
    const A = maps.light && maps.light.userData.image,
      B = maps.dark && maps.dark.userData.image;
    if (!A || !B || typeof document === 'undefined') return maps.light || null;
    const w = A.naturalWidth || A.width,
      h = A.naturalHeight || A.height,
      px = img => {
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const g = c.getContext('2d', { willReadFrequently: true });
        g.drawImage(img, 0, 0, w, h);
        return [c, g, g.getImageData(0, 0, w, h)];
      };
    const [canvas, g, a] = px(A),
      b = px(B)[2],
      k = vitToneMix(hex),
      mixed = mixHex(VIT_LIGHT, VIT_DARK, k),
      want = hexRGB(hex),
      have = hexRGB(mixed),
      tint = [0, 1, 2].map(i => lerp(1, want[i] / Math.max(1, have[i]), 0.35)),
      d = a.data,
      e = b.data;
    for (let i = 0; i < d.length; i += 4) for (let c = 0; c < 3; c++) d[i + c] = Math.round(clamp((d[i + c] + (e[i + c] - d[i + c]) * k) * tint[c], 0, 255));
    g.putImageData(a, 0, 0);
    const tex = new T3.CanvasTexture(canvas);
    tex.colorSpace = T3.SRGBColorSpace;
    tex.flipY = false;
    tex.anisotropy = 4;
    tex.name = 'vitruvian:albedo:' + hex;
    vitAlbedos.set(hex, tex);
    return tex;
  }
  /** Whether a cast person is the Vitruvian model: its GLB is embedded, the options do not ask for another body. */
  const useVitruvian = (kind, o) =>
    VIT_MEMBERS.includes(kind) && !(o && (o.body === 'sculpt' || o.body === 'makehuman' || o.base === 'makehuman' || o.base === 'sculpt' || o.base === 'stylized')) && !(kind !== 'child' && o && typeof o.age === 'number' && o.age < 14) && !!(REAL.gltf && REAL.gltf.parsed && REAL.gltf.parsed[vitFile(kind)]);

  /** A person on the Vitruvian model: { root, update, head } — the same contract as buildMakeHuman. */
  /** The build morph's gain for a Vitruvian DEF bone (its name as three sanitizes it: no dots): how far a point it carries
   * moves from the bone's axis, as a share of its distance — the trunk most, the upper limbs less, the forearms and shins
   * least; the head, the neck, the hands and the feet keep their shape. `build` 0…1 (average 0.45: no change). */
  const vitBuildGain = (name, build) => {
    const d = clamp(build) - 0.45;
    if (/DEF-spine(00[0-3])?$|abdomen|pelvis|breast|chest|shoulder/.test(name)) return d * 0.8;
    if (/forearm|shin/.test(name)) return d * 0.4;
    if (/upper_arm|thigh/.test(name)) return d * 0.62;
    return 0;
  };
  /** …and the belly: a heavy build's abdomen also comes forward (front points only). */
  const vitBellyGain = (name, build) => (/abdomen|DEF-spine(00[12])?$/.test(name) ? Math.max(0, clamp(build) - 0.45) * 1.1 : 0);
  /** `build` as a body morph on the skinned meshes of a Vitruvian person at rest (the skin and the clothes move alike,
   * because they ride the same bones): each point moves from the axis of every bone that carries it, by its weight. */
  /** A quantized position attribute (gltfpack: unsigned 16-bit, unnormalized, scaled by the node) as floats, so a point
   * can move below 0 or between the steps without wrapping round or snapping. */
  function floatPositions(T3, geo) {
    const a = geo.attributes.position;
    if (!a || a.array instanceof Float32Array) return;
    const f = new Float32Array(a.count * 3);
    for (let i = 0; i < a.count; i++) f.set([a.getX(i), a.getY(i), a.getZ(i)], i * 3);
    geo.setAttribute('position', new T3.BufferAttribute(f, 3));
  }
  function vitBuild(T3, meshes, build) {
    if (Math.abs(clamp(build) - 0.45) < 0.01) return;
    const front = new T3.Vector3(),
      p = new T3.Vector3(),
      r = new T3.Vector3(),
      off = new T3.Vector3();
    for (const m of meshes) {
      if (!m || !m.isSkinnedMesh) continue;
      m.geometry = m.geometry.clone(); // the clone of the glTF scene shares its geometry: morph this person's own copy
      floatPositions(T3, m.geometry);
      const pos = m.geometry.attributes.position,
        si = m.geometry.attributes.skinIndex,
        sw = m.geometry.attributes.skinWeight,
        inv = new T3.Matrix4().copy(m.matrixWorld).invert(),
        axes = m.skeleton.bones.map(b => ({
          h: b.getWorldPosition(new T3.Vector3()).applyMatrix4(inv),
          d: new T3.Vector3(0, 1, 0).applyQuaternion(b.getWorldQuaternion(new T3.Quaternion())).transformDirection(inv),
          g: vitBuildGain(b.name, build),
          belly: vitBellyGain(b.name, build),
        }));
      front.set(0, 0, 1).transformDirection(inv);
      for (let i = 0; i < pos.count; i++) {
        p.fromBufferAttribute(pos, i);
        off.set(0, 0, 0);
        for (let k = 0; k < 4; k++) {
          const w = sw.getComponent(i, k),
            a = axes[si.getComponent(i, k)];
          if (!a || w <= 0 || (!a.g && !a.belly)) continue;
          r.copy(p).sub(a.h);
          r.addScaledVector(a.d, -r.dot(a.d)); // the radial part: from the bone's axis to the point
          off.addScaledVector(r, w * a.g);
          const f = r.dot(front);
          if (a.belly && f > 0) off.addScaledVector(front, w * a.belly * f);
        }
        if (off.lengthSq()) pos.setXYZ(i, p.x + off.x, p.y + off.y, p.z + off.z);
      }
      pos.needsUpdate = true;
      m.geometry.computeBoundingSphere();
    }
  }

  /**
   * A person's complexion on a Vitruvian body (complexionOf / complexionAt): the shape moves the skin and the brows in their
   * rest pose (before anything reads their points), the tint is a vertex colour on the skin (three multiplies it into the
   * albedo). `eyeW` = { L, R } world points of the eyes. → per-vertex colours for the skin, or null.
   */
  function vitComplexion(T3, parts, eyeW, C) {
    if (!C || (!C.on && !C.shape) || !parts.skin) return null;
    const mid = eyeW.L.clone().add(eyeW.R).multiplyScalar(0.5),
      io = Math.max(0.03, eyeW.L.distanceTo(eyeW.R)),
      lr = Math.sign(eyeW.L.x - eyeW.R.x) || 1, // the person's left toward +x in the frame
      v = new T3.Vector3(),
      w = new T3.Vector3();
    let colours = null;
    for (const role of ['skin', 'brows']) {
      const m = parts[role];
      if (!m) continue;
      m.updateMatrixWorld(true);
      m.geometry = m.geometry.clone(); // the glTF clone shares its geometry: this person's own copy, in floats
      floatPositions(T3, m.geometry);
      const g = m.geometry,
        pos = g.attributes.position,
        si = g.attributes.skinIndex,
        sw = g.attributes.skinWeight,
        bones = m.skeleton ? m.skeleton.bones : [],
        isEar = bones.map(b => /^DEF-ear/.test(b.name)),
        inv = new T3.Matrix4().copy(m.matrixWorld).invert(),
        col = role === 'skin' && C.on ? new Float32Array(pos.count * 3) : null;
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i);
        w.copy(v).applyMatrix4(m.matrixWorld);
        let ear = 0;
        if (si && sw) for (let k = 0; k < 4; k++) if (isEar[si.getComponent(i, k)]) ear += sw.getComponent(i, k);
        const x = ((w.x - mid.x) * lr) / io,
          y = (w.y - mid.y) / io,
          z = (w.z - mid.z) / io,
          near = x * x + (y + 0.8) * (y + 0.8) < 9, // the head and the neck only
          f = near ? complexionAt(C, x, y, z, Math.min(1, Math.max(ear, earAt(x, y, z)))) : null;
        if (col) col.set(f ? f.tint : [1, 1, 1], i * 3);
        if (f && (f.move[0] || f.move[1] || f.move[2])) {
          w.x += f.move[0] * lr;
          w.y += f.move[1];
          w.z += f.move[2];
          w.applyMatrix4(inv);
          pos.setXYZ(i, w.x, w.y, w.z);
        }
      }
      pos.needsUpdate = true;
      g.computeBoundingSphere();
      if (col) colours = col;
    }
    return colours;
  }
  /**
   * The skin's thickness per vertex (thicknessAt, on the head; 0 elsewhere) as an attribute `thick` on its geometry —
   * its own copy, so it never reaches another person built from the same file. → the Float32Array.
   */
  function vitThickness(T3, skin, eyeW, owned) {
    if (!skin) return null;
    skin.updateMatrixWorld(true);
    if (!owned) {
      skin.geometry = skin.geometry.clone();
      floatPositions(T3, skin.geometry);
    }
    const g = skin.geometry,
      pos = g.attributes.position,
      si = g.attributes.skinIndex,
      sw = g.attributes.skinWeight,
      bones = skin.skeleton ? skin.skeleton.bones : [],
      isEar = bones.map(b => /^DEF-ear/.test(b.name)),
      mid = eyeW.L.clone().add(eyeW.R).multiplyScalar(0.5),
      io = Math.max(0.03, eyeW.L.distanceTo(eyeW.R)),
      lr = Math.sign(eyeW.L.x - eyeW.R.x) || 1,
      w = new T3.Vector3(),
      th = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      w.fromBufferAttribute(pos, i).applyMatrix4(skin.matrixWorld);
      const x = ((w.x - mid.x) * lr) / io,
        y = (w.y - mid.y) / io,
        z = (w.z - mid.z) / io;
      if (x * x + (y + 0.8) * (y + 0.8) >= 9) continue;
      let ear = 0;
      if (si && sw) for (let k = 0; k < 4; k++) if (isEar[si.getComponent(i, k)]) ear += sw.getComponent(i, k);
      th[i] = thicknessAt(x, y, z, Math.max(ear, earAt(x, y, z)));
    }
    g.setAttribute('thick', new T3.BufferAttribute(th, 1));
    return th;
  }
  /**
   * A person's moles on a copy of their albedo: small soft brown discs at seeded points of the face and the neck (the skin's
   * UVs; the atlas is glTF's, flipY false). Pure of the seed. → a CanvasTexture, or the albedo when there are none.
   */
  function vitMoles(T3, albedo, skin, eyeW, C) {
    const img = albedo && albedo.image;
    if (!C || !C.on || !C.moles || !img || typeof document === 'undefined' || !skin.geometry.attributes.uv) return albedo;
    const W = img.width,
      H = img.height,
      cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    const g = cv.getContext('2d');
    g.drawImage(img, 0, 0);
    const pos = skin.geometry.attributes.position,
      uv = skin.geometry.attributes.uv,
      idx = skin.geometry.index,
      mid = eyeW.L.clone().add(eyeW.R).multiplyScalar(0.5),
      io = eyeW.L.distanceTo(eyeW.R),
      v = new T3.Vector3(),
      cand = [];
    skin.updateMatrixWorld(true);
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(skin.matrixWorld);
      const x = (v.x - mid.x) / io,
        y = (v.y - mid.y) / io,
        z = (v.z - mid.z) / io;
      // the cheeks, the temples, the jaw and the neck: not the eyes, the nose's tip or the lips
      if (z > -0.8 && Math.abs(x) < 1.05 && y < 0.5 && y > -2.6 && !(Math.abs(x) < 0.85 && y > -0.45) && !(Math.abs(x) < 0.3 && y > -0.9) && !(Math.abs(x) < 0.5 && Math.abs(y + 1.12) < 0.22)) cand.push(i);
    }
    if (!cand.length) return albedo;
    // texels per metre on the face: a few triangles' UV length over their world length
    let tpm = 0,
      n = 0;
    const a = new T3.Vector3(),
      b = new T3.Vector3();
    for (let t = 0; t < Math.min(idx ? idx.count : 0, 30000) && n < 200; t += 3 * 37) {
      const i = idx.getX(t),
        j = idx.getX(t + 1);
      a.fromBufferAttribute(pos, i).applyMatrix4(skin.matrixWorld);
      b.fromBufferAttribute(pos, j).applyMatrix4(skin.matrixWorld);
      const d = a.distanceTo(b),
        du = Math.hypot((uv.getX(i) - uv.getX(j)) * W, (uv.getY(i) - uv.getY(j)) * H);
      if (d > 1e-4 && Math.abs(a.y - mid.y) < 3 * io) (tpm += du / d), n++;
    }
    tpm = n ? tpm / n : W / 0.6;
    for (let k = 0; k < C.moles; k++) {
      const i = cand[Math.floor(hash(C.seed + 503, k) * cand.length)],
        px = uv.getX(i) * W,
        py = uv.getY(i) * H,
        rad = Math.max(1.5, (0.0007 + 0.0011 * hash(C.seed + 509, k)) * tpm),
        dk = 0.55 + 0.3 * hash(C.seed + 521, k),
        gr = g.createRadialGradient(px, py, 0, px, py, rad);
      gr.addColorStop(0, `rgba(58,34,24,${dk})`);
      gr.addColorStop(0.6, `rgba(70,42,30,${dk * 0.85})`);
      gr.addColorStop(1, 'rgba(80,50,36,0)');
      g.fillStyle = gr;
      g.beginPath();
      g.arc(px, py, rad, 0, Math.PI * 2);
      g.fill();
    }
    const tex = new T3.CanvasTexture(cv);
    tex.colorSpace = albedo.colorSpace;
    tex.flipY = albedo.flipY;
    tex.anisotropy = albedo.anisotropy;
    tex.name = albedo.name + ':moles';
    return tex;
  }

  function buildVitruvian(kind, ctx) {
    const { T3, mat, o, rng, S } = ctx,
      sp = humanSpec(kind, o),
      g = REAL.gltf.parsed[vitFile(kind)],
      maps = (REAL.gltf.parsed[VIT_MAPS] || {}).maps || {},
      info = JSON.parse((g.scene.userData && g.scene.userData.reely) || '{}'),
      scene = T3.SkeletonUtils ? T3.SkeletonUtils.clone(g.scene) : g.scene.clone(true),
      seed = (ctx.idleSeed = Math.floor(rng() * 1e5)),
      root = new T3.Group(),
      rig = new T3.Group(),
      strands = strandsOn(ctx);
    rig.add(scene);
    rig.updateMatrixWorld(true);
    // ── the parts, by their material's role
    const parts = {};
    scene.traverse(n => {
      if (!n.isMesh) return;
      const role = String((n.material && n.material.name) || '').replace(/^reely-/, '');
      parts[role] = n;
      n.castShadow = n.receiveShadow = true;
      n.frustumCulled = false;
    });
    if (!parts.skin) throw new Error(`${vitFile(kind)}: no skin mesh — run tools/vitruvian.py again`);
    const bones = {};
    scene.traverse(n => {
      if (n.isBone) bones[n.name] = n;
    });
    const san = n => n.replace(/\s/g, '_').replace(/[[\]./:]/g, ''), // three's GLTFLoader sanitizes node names (PropertyBinding)
      bone = n => bones[san('DEF-' + n)];
    // ── the rest: each bone's local and world rotation, and the skin's points where the bind pose puts them
    const restL = new Map(),
      restW = new Map();
    for (const n in bones) {
      restL.set(n, bones[n].quaternion.clone());
      restW.set(n, bones[n].getWorldQuaternion(new T3.Quaternion()));
    }
    const restPoints = (m, every = 1) => {
      const pos = m.geometry.attributes.position,
        v = new T3.Vector3(),
        out = [];
      for (let i = 0; i < pos.count; i += every) {
        v.fromBufferAttribute(pos, i);
        if (m.isSkinnedMesh) m.applyBoneTransform(i, v);
        out.push(m.localToWorld(v.clone()));
      }
      return out;
    };
    const skinPts = restPoints(parts.skin, 3);
    let minY = Infinity,
      maxY = -Infinity;
    for (const p of skinPts) (minY = Math.min(minY, p.y)), (maxY = Math.max(maxY, p.y));
    const wp = n => bone(n).getWorldPosition(new T3.Vector3());
    // ── build (slim · average · heavy): a body morph on the skin and the clothes, before anything reads their points
    vitBuild(T3, [parts.skin, parts.shirt, parts.pants], sp.build);
    // ── the complexion: this person's tints, moles and asymmetry (on the rest pose, before anything reads its points)
    const eyeRest = {};
    for (const side of ['L', 'R']) {
      const e0 = (info.eyes || {})[side] || [side === 'L' ? 0.033 : -0.033, -0.05, 1.63, 0.0125];
      eyeRest[side] = new T3.Vector3(e0[0], e0[2], -e0[1]);
    }
    const complexion = complexionOf(sp, o, o.seed != null && isFinite(+o.seed) ? Math.abs(Math.floor(+o.seed)) * 7919 + 13 : seed), // `seed` names a person
      skinTint = vitComplexion(T3, parts, eyeRest, complexion),
      thick = o.translucent === false ? null : vitThickness(T3, parts.skin, eyeRest, !!(complexion && (complexion.on || complexion.shape))); // thin flesh glows when backlit
    // ── materials
    const of = sp.outfit,
      skinBase = skinOf(ctx, { tone: sp.skin, age: sp.age, oil: o.oil, freckles: o.freckles, sss: 0.32, bump: 0.0012, name: 'skin', thick: !!thick }),
      skinMat = skinBase.clone();
    skinMat.onBeforeCompile = skinBase.onBeforeCompile;
    skinMat.customProgramCacheKey = () => (skinBase.customProgramCacheKey ? skinBase.customProgramCacheKey() : '') + ':vitruvian';
    skinMat.userData = Object.assign({}, skinBase.userData);
    const albedo = vitMoles(T3, vitAlbedo(T3, maps, sp.skin), parts.skin, eyeRest, complexion);
    if (skinTint) {
      parts.skin.geometry.setAttribute('color', new T3.BufferAttribute(skinTint, 3));
      skinMat.vertexColors = true;
    }
    if (albedo) {
      skinMat.map = albedo;
      skinMat.color.set('#ffffff');
    }
    const nmap = sp.age > 55 && maps.normal_old ? maps.normal_old : maps.normal;
    if (nmap) {
      skinMat.normalMap = nmap;
      const ns = nmap === maps.normal_old ? 0.28 : 0.8; // the aged relief is deep (a cheek fold reads as a scar above 0.3): a light hand
      skinMat.normalScale = new T3.Vector2(ns, ns);
    }
    if (maps.rough) {
      skinMat.roughnessMap = maps.rough; // Vitruvian's own roughness (× 0.9), as it is: three multiplies the two
      skinMat.roughness = 1;
    }
    // the feet wear shoes: the skin's triangles below the ankle take the shoe material (a second group)
    {
      const geo = parts.skin.geometry,
        idx = geo.index,
        pos = geo.attributes.position,
        v = new T3.Vector3(),
        ankle = wp('foot.L').y + 0.03,
        low = new Uint8Array(pos.count),
        wy = new Float32Array(pos.count);
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i);
        parts.skin.applyBoneTransform(i, v);
        wy[i] = parts.skin.localToWorld(v).y;
        low[i] = wy[i] < ankle ? 1 : 0;
      }
      const keep = [],
        feet = [];
      for (let t = 0; t < idx.count; t += 3) {
        const a = idx.getX(t), b = idx.getX(t + 1), c = idx.getX(t + 2); // prettier-ignore
        (low[a] && low[b] && low[c] ? feet : keep).push(a, b, c);
      }
      const g2 = geo.clone(),
        g3 = geo.clone();
      g2.setIndex(keep);
      g3.setIndex(feet);
      // a shoe, not a black foot: the toes smoothed toward one toe box (Taubin: no shrinking), the ankle's ring held where it
      // meets the skin, then the upper set a few millimetres proud, more toward the sole. The foot's own normals are kept:
      // recomputed on the split, quantized mesh they speckle
      if (feet.length) {
        floatPositions(T3, g3);
        const held = new Uint8Array(pos.count),
          nbr = new Map(),
          P3 = g3.attributes.position,
          N3 = g3.attributes.normal,
          unit = 1 / parts.skin.matrixWorld.getMaxScaleOnAxis();
        for (const i of keep) held[i] = 1;
        for (let t = 0; t < feet.length; t += 3)
          for (let a = 0; a < 3; a++) {
            const i = feet[t + a];
            if (!nbr.has(i)) nbr.set(i, new Set());
            nbr.get(i).add(feet[t + ((a + 1) % 3)]).add(feet[t + ((a + 2) % 3)]);
          }
        const free = [...nbr.keys()].filter(i => !held[i]),
          next = new Float32Array(free.length * 3);
        for (let it = 0; it < 10; it++) {
          const lam = it % 2 ? -0.53 : 0.5;
          free.forEach((i, j) => {
            let x = 0, y = 0, z = 0; // prettier-ignore
            const ns = nbr.get(i);
            for (const n of ns) (x += P3.getX(n)), (y += P3.getY(n)), (z += P3.getZ(n));
            const c = ns.size || 1;
            next[j * 3] = P3.getX(i) + lam * (x / c - P3.getX(i));
            next[j * 3 + 1] = P3.getY(i) + lam * (y / c - P3.getY(i));
            next[j * 3 + 2] = P3.getZ(i) + lam * (z / c - P3.getZ(i));
          });
          free.forEach((i, j) => P3.setXYZ(i, next[j * 3], next[j * 3 + 1], next[j * 3 + 2]));
        }
        if (N3)
          for (const i of free) {
            const k = (0.003 + 0.003 * sm(ankle, ankle - 0.08, wy[i])) * unit * sm(ankle, ankle - 0.025, wy[i]);
            P3.setXYZ(i, P3.getX(i) + N3.getX(i) * k, P3.getY(i) + N3.getY(i) * k, P3.getZ(i) + N3.getZ(i) * k);
          }
      }
      parts.skin.geometry = g2;
      parts.skin.material = skinMat;
      if (feet.length) {
        // a mesh of its own on the same skeleton (one material per mesh: the renderer reads one)
        const sh = new T3.SkinnedMesh(g3, mat('leather', { color: of.shoes || '#1d1a18' }));
        sh.name = 'shoes';
        sh.castShadow = sh.receiveShadow = true;
        sh.frustumCulled = false;
        parts.skin.parent.add(sh);
        sh.position.copy(parts.skin.position);
        sh.quaternion.copy(parts.skin.quaternion);
        sh.scale.copy(parts.skin.scale);
        sh.updateMatrixWorld(true);
        sh.bind(parts.skin.skeleton, parts.skin.bindMatrix);
      }
    }
    if (parts.mouth) {
      const mm = new T3.MeshPhysicalMaterial({ map: maps.mouth || null, color: maps.mouth ? '#ffffff' : '#c9a49a', roughness: 0.32, clearcoat: 0.6, clearcoatRoughness: 0.15 });
      parts.mouth.material = mm;
    }
    const lashCol = mixHex(sp.hair.color, '#000000', 0.7),
      browCol = browColOf(sp);
    if (parts.lashes) parts.lashes.material = new T3.MeshStandardMaterial({ color: lashCol, roughness: 0.55, side: T3.DoubleSide });
    if (parts.brows) parts.brows.material = new T3.MeshStandardMaterial({ color: browCol, roughness: 0.6, side: T3.DoubleSide });
    const topKind = of.coat ? 'knit' : of.sleeves === 'short' && !of.dress ? 'knit' : 'cloth',
      skirted = of.dress || of.skirt,
      fabric = (kind, color, pattern, accent, rep, extra) =>
        pattern && pattern !== 'plain' && typeof document !== 'undefined' ? mat(kind, Object.assign({ color: '#ffffff', map: patternTex(T3, pattern, color, accent || mixHex(color, '#ffffff', 0.7), rep) }, extra)) : mat(kind, Object.assign({ color }, extra));
    if (parts.shirt) parts.shirt.material = fabric(topKind, of.top, of.pattern, of.accent, 6);
    if (parts.pants)
      parts.pants.material = skirted
        ? mat('cloth', { color: of.legs || '#2a2226', roughness: 0.62, sheenColor: mixHex(of.legs || '#2a2226', '#ffffff', 0.4) }) // tights under the skirt
        : fabric('cloth', of.bottom || of.top, of.bottomPattern, null, 6);
    // a skirt (dress, skirt): a mesh of rings hung from the waist on the pants' own outline, skinned to the hips and the
    // thighs (the hem follows the legs)
    // ── long sleeves (stage 6): the Vitruvian shirt is a T-shirt; a long-sleeved outfit carries its sleeves on from
    // their hem to the wrist — a tube fitted to the arm's own outline (sleeveRings), opening into the T-shirt's sleeve
    // where it starts, each point skinned like the arm under it (the nearest arm vertex's bones and weights)
    const sleeveMeshes = [];
    if (of.sleeves !== 'short' && !of.dress && parts.shirt && parts.skin.isSkinnedMesh) {
      const sk = parts.skin,
        names = g0 => g0.skeleton.bones.map(b => b.name),
        weightOn = (m, nm, i, re) => {
          const si = m.geometry.attributes.skinIndex,
            sw = m.geometry.attributes.skinWeight;
          let w = 0;
          for (let k = 0; k < 4; k++) if (re.test(nm[si.getComponent(i, k)] || '')) w += sw.getComponent(i, k);
          return w;
        },
        skN = names(sk),
        shN = names(parts.shirt),
        skP = restPoints(sk, 1),
        shP = restPoints(parts.shirt, 1),
        fwdW = bone('toe.L') ? wp('toe.L').sub(wp('foot.L')) : new T3.Vector3(0, 0, 1);
      fwdW.y = 0;
      if (fwdW.lengthSq() < 1e-8) fwdW.set(0, 0, 1);
      fwdW.normalize();
      for (const S of ['L', 'R']) {
        if (!bone('upper_arm.' + S) || !bone('forearm.' + S) || !bone('hand.' + S)) continue;
        const a = wp('upper_arm.' + S),
          axis = wp('hand.' + S).sub(a),
          Lw = axis.length();
        axis.normalize();
        const u = fwdW.clone().addScaledVector(axis, -fwdW.dot(axis)).normalize(),
          v = new T3.Vector3().crossVectors(axis, u),
          frame = q => {
            const d = q.clone().sub(a);
            return [d.dot(axis), d.dot(u), d.dot(v)];
          },
          armRe = new RegExp('^DEF-(upper_arm|forearm)' + S),
          armIdx = [],
          arm = [],
          shirt = [];
        skP.forEach((q, i) => {
          if (weightOn(sk, skN, i, armRe) >= 0.5) armIdx.push(i), arm.push(frame(q));
        });
        shP.forEach((q, i) => {
          if (weightOn(parts.shirt, shN, i, new RegExp('^DEF-upper_arm' + S)) >= 0.5) shirt.push(frame(q));
        });
        if (arm.length < 50 || shirt.length < 20) continue;
        let sA = Infinity,
          sHem = -Infinity;
        for (const q of shirt) (sA = Math.min(sA, q[0])), (sHem = Math.max(sHem, q[0]));
        const s1 = Lw - 0.012,
          rings = sleeveRings(arm, shirt, sA, sHem, s1, frame(wp('forearm.' + S))[0]),
          M = rings[0].r.length,
          nv = rings.length * (M + 1),
          P = new Float32Array(nv * 3),
          UV = new Float32Array(nv * 2),
          SI = new Uint16Array(nv * 4),
          SW = new Float32Array(nv * 4),
          ssi = sk.geometry.attributes.skinIndex,
          ssw = sk.geometry.attributes.skinWeight,
          q = new T3.Vector3(),
          rest = [];
        rings.forEach((rg, j) => {
          for (let i = 0; i <= M; i++) {
            const th = (2 * PI * i) / M,
              r = rg.r[i % M],
              n = j * (M + 1) + i;
            q.copy(a).addScaledVector(axis, rg.s).addScaledVector(u, Math.cos(th) * r).addScaledVector(v, Math.sin(th) * r);
            // skinned like the arm under it: the nearest arm vertex's bones and weights
            let best = 0,
              bd = Infinity;
            for (let k = 0; k < armIdx.length; k++) {
              const d = skP[armIdx[k]].distanceToSquared(q);
              if (d < bd) (bd = d), (best = armIdx[k]);
            }
            for (let k = 0; k < 4; k++) (SI[n * 4 + k] = ssi.getComponent(best, k)), (SW[n * 4 + k] = ssw.getComponent(best, k));
            rest[n] = [q.x, q.y, q.z];
            sk.worldToLocal(q);
            P.set([q.x, q.y, q.z], n * 3);
            UV.set([i / M, 1 - rg.t], n * 2);
          }
        });
        const ix = [];
        for (let j = 0; j < rings.length - 1; j++)
          for (let i = 0; i < M; i++) {
            const c = j * (M + 1) + i,
              d = c + M + 1;
            ix.push(c, d, c + 1, c + 1, d, d + 1);
          }
        const g = new T3.BufferGeometry();
        g.setAttribute('position', new T3.BufferAttribute(P, 3));
        g.setAttribute('uv', new T3.BufferAttribute(UV, 2));
        g.setAttribute('skinIndex', new T3.BufferAttribute(SI, 4));
        g.setAttribute('skinWeight', new T3.BufferAttribute(SW, 4));
        g.setIndex(ix);
        g.computeVertexNormals();
        const sl = new T3.SkinnedMesh(g, fabric(topKind, of.top, of.pattern, of.accent, 3, { side: 2 }));
        sl.name = 'sleeve.' + S;
        sl.castShadow = sl.receiveShadow = true;
        sl.frustumCulled = false;
        sk.parent.add(sl);
        sl.position.copy(sk.position);
        sl.quaternion.copy(sk.quaternion);
        sl.scale.copy(sk.scale);
        sl.updateMatrixWorld(true);
        sl.bind(sk.skeleton, sk.bindMatrix);
        sl.userData.rest = rest; // its rest points in the world, as built (the crease attribute reads them)
        sleeveMeshes.push(sl);
      }
    }
    // ── creases (stage 6): the shirt gathers at the elbows, the trousers at the knees and where they break over the
    // shoes; each garment's `crease` attribute (creaseVerts) and one uniform of amounts per person (creaseAt, update)
    const creaseId = 'vit' + ++CREASE_SEQ,
      creaseJoints = vitCreaseJoints(T3, wp, bone),
      creased = [];
    for (const [g, ids] of [...sleeveMeshes.map(m => [m, [1, 2]]), [skirted ? null : parts.pants, [3, 4, 5, 6]]]) {
      if (!g || !g.isSkinnedMesh || !creaseJoints) continue;
      const js = creaseJoints.filter(j => ids.includes(j.id)),
        names = g.skeleton.bones.map(b => b.name),
        si = g.geometry.attributes.skinIndex,
        sw = g.geometry.attributes.skinWeight,
        pts = g.userData.rest || restPoints(g, 1).map(q => [q.x, q.y, q.z]),
        member = (i, j) => {
          let m = 0;
          for (let k = 0; k < 4; k++) if (j.bones.test(names[si.getComponent(i, k)] || '')) m += sw.getComponent(i, k);
          return m;
        };
      g.geometry = g.geometry.clone();
      g.geometry.setAttribute('crease', new T3.BufferAttribute(creaseVerts(pts, member, js), 4));
      const m0 = g.material,
        made = m0.userData && m0.userData.made;
      if (made) g.material = mat(made[0], Object.assign({}, made[1], { patch: 'crease', crease: creaseId }));
      creased.push(g);
    }
    const clothInfo = (root.userData.cloth = { garments: creased.map(m => ({ name: m.name, creased: m.geometry.attributes.crease ? m.geometry.attributes.crease.array.filter((x, i) => i % 4 === 1 && x > 0.05).length : 0 })), sleeves: sleeveMeshes.length, want: of.sleeves !== 'short' && !of.dress ? 2 : 0, crease: null, skirt: null });
    const creasePairs = [['upper_arm.L', 'forearm.L'], ['upper_arm.R', 'forearm.R'], ['thigh.L', 'shin.L'], ['thigh.R', 'shin.R'], ['shin.L', 'foot.L'], ['shin.R', 'foot.R']],
      creaseRest = creased.length ? creasePairs.map(([a, b]) => jointBend(T3, bone(a), bone(b), 0)) : null;
    let skirtSwing = null; // the skirt's swing morphs and its drop below the waist (update: clothAt)
    const hem = skirted ? SKIRTS[of.skirt] || SKIRTS.knee : null;
    if (hem != null && parts.pants) {
      const pts = restPoints(parts.pants, 1),
        pl = wp('pelvis.L'),
        pr = wp('pelvis.R'),
        cx = (pl.x + pr.x) / 2,
        cz = (pl.z + pr.z) / 2,
        knee = wp('shin.L').y,
        ankle = wp('foot.L').y,
        crotch = lerp(wp('thigh.L').y, knee, 0.18);
      let waist = -Infinity;
      for (const q of pts) waist = Math.max(waist, q.y);
      waist -= 0.015;
      const BIN = 0.012,
        bins = new Map();
      for (const q of pts) {
        const k = Math.round(q.y / BIN),
          b = bins.get(k) || { rx: 0, zf: 0, zb: 0 };
        b.rx = Math.max(b.rx, Math.abs(q.x - cx));
        b.zf = Math.max(b.zf, q.z - cz);
        b.zb = Math.max(b.zb, cz - q.z);
        bins.set(k, b);
      }
      const hemY = hemAt(hem, crotch, knee, ankle),
        R = 28,
        Mseg = 64,
        rings = skirtRings(y => bins.get(Math.round(y / BIN)) || null, waist, hemY, R, ctx.place || ctx.walkSpec ? 0.02 : 0.012, 0.05 + 0.03 * Math.max(0, hem - 1)),
        bi = n => parts.skin.skeleton.bones.indexOf(bone(n)),
        iS = bi('spine'),
        iL = bi('thigh.L'),
        iR = bi('thigh.R'),
        sideL = Math.sign(wp('thigh.L').x - cx) || 1,
        nv = (R + 1) * (Mseg + 1),
        P = new Float32Array(nv * 3),
        UV = new Float32Array(nv * 2),
        SI = new Uint16Array(nv * 4),
        SW = new Float32Array(nv * 4),
        MS = clothMorphs(nv),
        v = new T3.Vector3();
      for (let j = 0; j <= R; j++) {
        const r = rings[j];
        for (let i = 0; i <= Mseg; i++) {
          const a = (i / Mseg) * Math.PI * 2,
            fold = 1 + 0.03 * r.t * Math.sin(a * 11 + seed) + 0.015 * r.t * Math.sin(a * 5 + 1.3), // the drape's folds, deeper toward the hem
            ca = Math.cos(a),
            x = cx + r.rx * Math.sin(a) * fold,
            z = cz + (ca >= 0 ? r.zf : r.zb) * ca * fold,
            n = j * (Mseg + 1) + i;
          v.set(x, r.y, z);
          parts.skin.worldToLocal(v);
          P[n * 3] = v.x;
          P[n * 3 + 1] = v.y;
          P[n * 3 + 2] = v.z;
          clothMorph(MS, n, r.t, x - cx, z - cz, (dx, dz) => {
            const q = new T3.Vector3(x + dx, r.y, z + dz);
            parts.skin.worldToLocal(q);
            return [q.x - v.x, q.y - v.y, q.z - v.z];
          });
          UV[n * 2] = i / Mseg;
          UV[n * 2 + 1] = 1 - r.t;
          // (stage 16: a body that walks, sits or leans carries the skirt on its thighs from higher up, or the thighs
          // swinging forward would come through the cloth; a person who stands keeps the skirt as it was)
          const leg = ctx.place || ctx.walkSpec ? sm(-0.04, 0.3, r.t) : sm(0.12, 0.85, r.t),
            wl = sm(-0.05, 0.05, (x - cx) * sideL);
          SI.set([iS, iL, iR, 0], n * 4);
          SW.set([1 - leg, leg * wl, leg * (1 - wl), 0], n * 4);
        }
      }
      const ix = [];
      for (let j = 0; j < R; j++)
        for (let i = 0; i < Mseg; i++) {
          const a = j * (Mseg + 1) + i,
            b = a + Mseg + 1;
          ix.push(a, b, a + 1, a + 1, b, b + 1);
        }
      const g = new T3.BufferGeometry();
      g.setAttribute('position', new T3.BufferAttribute(P, 3));
      g.setAttribute('uv', new T3.BufferAttribute(UV, 2));
      g.setAttribute('skinIndex', new T3.BufferAttribute(SI, 4));
      g.setAttribute('skinWeight', new T3.BufferAttribute(SW, 4));
      g.setIndex(ix);
      g.computeVertexNormals();
      clothGeometry(T3, g, MS);
      const col = of.skirtColor || of.top,
        sk = new T3.SkinnedMesh(g, fabric('cloth', col, of.skirtColor ? null : of.pattern, of.accent, 3, { side: 2 }));
      sk.name = 'skirt';
      sk.updateMorphTargets();
      skirtSwing = { mesh: sk, drop: waist - hemY };
      sk.castShadow = sk.receiveShadow = true;
      sk.frustumCulled = false;
      parts.skin.parent.add(sk);
      sk.position.copy(parts.skin.position);
      sk.quaternion.copy(parts.skin.quaternion);
      sk.scale.copy(parts.skin.scale);
      sk.updateMatrixWorld(true);
      sk.bind(parts.skin.skeleton, parts.skin.bindMatrix);
    }
    if (parts.scalp) parts.scalp.visible = false; // the tool's scalp cut: the hair grows on the skin's own head instead
    // ── the head: eyeballs in the sockets (the GLB's extras, Blender's frame → glTF's), hair on the scalp. Everything on
    // the head rides `onHead`, a frame on the head bone whose axes are the world's at rest (rigify bones carry a roll):
    // head-local points are world offsets from the head bone, as in the MakeHuman cast
    const headBone = bone('spine.006'),
      headPos = headBone.getWorldPosition(new T3.Vector3()),
      onHead = new T3.Group();
    onHead.quaternion.copy(restW.get(headBone.name)).invert();
    headBone.add(onHead);
    const hl = p => p.clone().sub(headPos);
    const eyes = [],
      eyeW = {};
    for (const side of ['L', 'R']) {
      const e0 = (info.eyes || {})[side] || [side === 'L' ? 0.033 : -0.033, -0.05, 1.63, 0.0125],
        w = new T3.Vector3(e0[0], e0[2], -e0[1]);
      eyeW[side] = w;
      const e = REAL.eyeball(T3, mat, e0[3] * 0.97, sp.eyes, seed + (side === 'L' ? 0 : 1), { glint: 0.07, shaped: true });
      e.position.copy(hl(w));
      onHead.add(e);
      eyes.push(e);
    }
    const eyeMid = eyeW.L.clone().add(eyeW.R).multiplyScalar(0.5),
      eyeL = hl(eyeMid),
      F = MM * 1000;
    // the head's skin in head-local metres: the vertices the head bone carries more than half of
    const sg = parts.skin.geometry,
      spos = sg.attributes.position,
      sidx = sg.attributes.skinIndex,
      swt = sg.attributes.skinWeight,
      hbi = parts.skin.skeleton.bones.indexOf(headBone),
      nb = spos.count,
      B = new Float32Array(nb * 3),
      share = new Float32Array(nb),
      vv = new T3.Vector3();
    for (let i = 0; i < nb; i++) {
      for (let c = 0; c < 4; c++) if (sidx.getComponent(i, c) === hbi) share[i] += swt.getComponent(i, c);
      if (share[i] < 0.5) continue;
      vv.fromBufferAttribute(spos, i);
      parts.skin.applyBoneTransform(i, vv);
      parts.skin.localToWorld(vv).sub(headPos);
      B[i * 3] = vv.x;
      B[i * 3 + 1] = vv.y;
      B[i * 3 + 2] = vv.z;
    }
    const isHead = i => share[i] >= 0.5;
    let topY = -Infinity;
    for (let i = 0; i < nb; i++) if (isHead(i)) topY = Math.max(topY, B[i * 3 + 1]);
    // the face's landmarks from the eyes, in an adult's measures scaled by this head (eye line to vertex: 0.115 m)
    const hs = clamp((topY - eyeL.y) / 0.115, 0.7, 1.2),
      mouthY = eyeL.y - 0.068 * hs,
      chinY = eyeL.y - 0.122 * hs,
      browY = eyeL.y + 0.022 * hs,
      earZ = eyeL.z - 0.085 * hs,
      hairline = browY + (sp.sex > 0.5 ? 0.026 : 0.03) * hs + (sp.age > 50 && sp.sex < 0.5 ? 0.008 : 0),
      scalpAt = (x, y, z) => {
        const front = sm(earZ - 0.01, earZ + 0.03, z),
          line = lerp(mouthY + 0.02, hairline - Math.min(0.025, Math.abs(x) * 0.25), front),
          ear = Math.abs(x) > 0.055 * hs && y < eyeL.y + 0.02 * hs && y > eyeL.y - 0.05 * hs && z > earZ - 0.04 * hs && z < earZ + 0.035 * hs ? 0 : 1;
        return sm(line - 0.004, line + 0.014, y) * ear; // a soft hairline: the density ramps over 18 mm
      };
    const sIndex = parts.skin.geometry.index.array;
    if (strands && GROOM[sp.hair.style] !== 'bald') {
      const sub = mhSubMesh(B, sIndex, i => isHead(i) && B[i * 3 + 1] > mouthY - 0.01, p => p.map(v => v * F));
      if (sub.index.length) {
        const g0 = new T3.BufferGeometry();
        g0.setAttribute('position', new T3.BufferAttribute(sub.pos, 3));
        g0.setIndex(sub.index);
        g0.computeVertexNormals();
        // the cranium as an ellipsoid: width and depth in a band above the ears, height from the crown down past the eyes
        const band = [];
        for (let i = 0; i < nb; i++) if (isHead(i) && B[i * 3 + 1] > eyeL.y + 0.02 && B[i * 3 + 1] < eyeL.y + 0.06) band.push([B[i * 3], B[i * 3 + 2]]);
        const lo = [0, 1].map(k => Math.min(...band.map(p => p[k]))),
          hi = [0, 1].map(k => Math.max(...band.map(p => p[k]))),
          ry = (topY - (eyeL.y - 0.035)) / 2,
          skullC = [((lo[0] + hi[0]) / 2) * F, (topY - ry) * F, ((lo[1] + hi[1]) / 2) * F],
          skullR = [((hi[0] - lo[0]) / 2) * F * 1.02, ry * F * 1.02, ((hi[1] - lo[1]) / 2) * F * 1.02],
          neck = hl(wp('spine.004')).multiplyScalar(F),
          chest = hl(wp('spine.003')).multiplyScalar(F),
          hairStyle = GROOM[sp.hair.style] || 'short',
          hb = REAL.hair.spec({ style: hairStyle }),
          base = new T3.Mesh(g0, skinMat),
          grp = new T3.Group();
        grp.scale.setScalar(1 / F);
        const hm = ctx.hair(base, {
          style: hairStyle,
          color: sp.hair.color,
          length: hb.length * sp.hair.length,
          curl: sp.hair.curl ? Math.max(hb.curl, sp.hair.curl) : hb.curl,
          seed: o.seed != null && isFinite(+o.seed) ? (Math.abs(Math.floor(+o.seed)) % 9973) + 7 : 7, // a seeded person grows their own hair
          ...Object.fromEntries(['flyaway', 'patchy', 'strandVar', 'shiftVar'].filter(k => sp.hair[k] != null).map(k => [k, sp.hair[k]])),
          region: (x, y, z) => scalpAt(x / F, y / F, z / F),
          collide: [{ at: skullC, r: skullR }, { at: [neck.x, neck.y, neck.z], r: [0.2, 0.3, 0.22] }, { at: [chest.x, chest.y + 0.05, chest.z - 0.05], r: [0.62, 0.22, 0.3] }],
          center: [skullC[0], skullC[1] + skullR[1] * 0.2, skullC[2]],
          bunAt: [0, skullC[1] + skullR[1] * 0.75, skullC[2] - skullR[2] * 0.95],
        });
        if (hm) {
          grp.add(hm);
          // a scalp cap in the hair's colour under the roots: the skin between strands reads as hair, not bare scalp
          // its edge is feathered (vertex alpha from the scalp's density), so no hard line crosses the forehead
          const capI = [],
            P = sub.pos,
            nv = P.length / 3,
            sv = new Float32Array(nv),
            rgba = new Float32Array(nv * 4);
          for (let i = 0; i < nv; i++) {
            sv[i] = scalpAt(P[i * 3] / F, P[i * 3 + 1] / F, P[i * 3 + 2] / F);
            rgba.set([1, 1, 1, sm(0.05, 0.95, sv[i])], i * 4);
          }
          for (let t = 0; t < sub.index.length; t += 3) if (Math.max(sv[sub.index[t]], sv[sub.index[t + 1]], sv[sub.index[t + 2]]) > 0.05) capI.push(sub.index[t], sub.index[t + 1], sub.index[t + 2]);
          if (capI.length) {
            const gc = g0.clone();
            gc.setIndex(capI);
            gc.setAttribute('color', new T3.BufferAttribute(rgba, 4));
            const cap = new T3.Mesh(gc, new T3.MeshStandardMaterial({ color: mixHex(sp.hair.color, '#000000', 0.25), roughness: 0.85, vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
            cap.name = 'scalp-cap';
            grp.add(cap);
          }
          grp.name = 'hair';
          onHead.add(grp);
        }
      }
    }
    if (strands && sp.beard > 0.3) {
      const noseY = mouthY + 0.025,
        sub = mhSubMesh(B, sIndex, i => isHead(i) && B[i * 3 + 2] > earZ + 0.02 && B[i * 3 + 1] < noseY && B[i * 3 + 1] > chinY - 0.03 && !(Math.abs(B[i * 3]) < 0.03 && Math.abs(B[i * 3 + 1] - mouthY) < 0.012), p => p.map(v => v * F));
      if (sub.index.length) {
        const g0 = new T3.BufferGeometry();
        g0.setAttribute('position', new T3.BufferAttribute(sub.pos, 3));
        g0.setIndex(sub.index);
        g0.computeVertexNormals();
        const grp = new T3.Group(),
          hm = ctx.hair(new T3.Mesh(g0, skinMat), { style: 'stubble', color: browColOf(sp), seed: 23, swing: 0 });
        grp.scale.setScalar(1 / F);
        if (hm) {
          grp.add(hm);
          grp.name = 'stubble';
          onHead.add(grp);
        }
      }
    }
    const anchor = new T3.Object3D();
    anchor.position.set(0, eyeL.y - 0.035, eyeL.z);
    onHead.add(anchor);
    // the person stands on y = 0 at their height
    const k = sp.H / (maxY - minY);
    rig.position.y = -minY;
    root.scale.setScalar(k);
    root.add(rig);
    // ── posing: a rotation about the world's axes at rest, composed in each bone's own frame (rigify bones carry a roll)
    const Qt = new T3.Quaternion(),
      Qi = new T3.Quaternion(),
      E = new T3.Euler(),
      fix = new Map();
    const setW = (n, Qw) => {
      n = san(n);
      const b = bones[n];
      if (!b) return;
      const rw = restW.get(n);
      Qi.copy(rw).invert();
      b.quaternion.copy(restL.get(n)).multiply(Qi).multiply(Qw).multiply(rw);
    };
    const pose = (name, x, y, z, q) => {
      const n = 'DEF-' + name;
      E.set(x, y, z);
      Qt.setFromEuler(E);
      if (q) Qt.premultiply(q); // a gesture's turn of the hand (armRig)
      const f = fix.get(san(n));
      if (f) Qt.multiply(f);
      setW(n, Qt);
    };
    // the rest pose: arms down from the A pose, elbows a little bent. Each fix is a world rotation that turns the bone's
    // rest direction into the wanted one, less what its parent's fix already turned (the fixes compose down the chain)
    const arms = armRig(
      T3,
      fix,
      [['L', 1], ['R', -1]].map(([s, sx]) => {
        const a = wp('upper_arm.' + s),
          b = wp('forearm.' + s),
          c = wp('hand.' + s);
        return { upper: san('DEF-upper_arm.' + s), fore: san('DEF-forearm.' + s), sx, bindUp: b.clone().sub(a).normalize(), bindFore: c.clone().sub(b).normalize(), restUp: new T3.Vector3(sx * 0.16, -1, -0.02).normalize(), restFore: new T3.Vector3(sx * 0.1, -1, 0.22).normalize() };
      })
    );
    // the hands: a relaxed curl toward the palm (HAND_CURL), each finger about the axis across it in the palm's plane
    const hands = handAxes(T3, n => (bones[san(n)] ? bones[san(n)].getWorldPosition(new T3.Vector3()) : null), (s, f, j) => `DEF-${f === 'thumb' ? f : 'f_' + f}.0${j}.${s}`, ['L', 'R']);
    root.userData.body = { hips: bone('spine'), chest: bone('spine.003'), shoulders: [bone('upper_arm.L'), bone('upper_arm.R')], hands: ['L', 'R'].map(s => ['hand', 'f_middle.01', 'f_middle.02', 'f_middle.03'].map(n => bone(n + '.' + s))) };
    // ── the face's drivers (the rig of this file)
    const lipsTrack = !!o.lips && R.kinetic && S && S.words ? R.kinetic.mouthOf(S) : null,
      acting = actingOf(o, S, seed),
      poses = acting.poses,
      face = { mouth: lipsTrack, words: S && S.words, poses, emotions: acting.emotions, gestures: acting.gestures, listen: acting.listen, flinch: acting.flinch, face: o.face, seed: seed + 3, blink: o.blink !== false, micro: o.micro !== false },
      gaze = eyeDriver(o, seed, S),
      morphed = [];
    scene.traverse(n => {
      if (n.isMesh && n.morphTargetDictionary) morphed.push(n);
    });
    root.userData.rig = face;
    root.userData.vitruvian = { member: kind, height: sp.H, scale: k, keys: info.keys || [] };
    root.userData.complexion = complexion;
    // the thin flesh's share of the head's skin and how thin it is where it is thinnest (null: translucent: false)
    root.userData.translucency = thick ? { thin: +(thick.filter(v => v > 0.5).length / Math.max(1, thick.filter(v => v > 0).length)).toFixed(4), max: +Math.max(...thick).toFixed(3), ears: +(thick.filter(v => v > 0.85).length) } : null;
    const hips0 = bone('spine').position.clone();
    // ── bodies in the set (stage 16): the legs by IK for a walk, a seat or a lean; a thing held in the hand with a grip.
    // A person with none of these keys never enters this code: the stance and the arms below stay as they were.
    const held = holdOf(o.hold, hash(seed, 1401) < 0.12 ? 0 : 1),
      place = ctx.place || null,
      walkSpec = ctx.walkSpec || null;
    let B16 = null;
    if (held || place || walkSpec) {
      if (held) face.gestures = freeHandPlan(face.gestures, held.side); // the free hand gestures
      const Vq = () => new T3.Quaternion(),
        Vv = () => new T3.Vector3(),
        sceneQ = Vq(),
        rp = n => scene.worldToLocal(bone(n).getWorldPosition(Vv())), // a bone's position in the rig's own frame, now
        delta = n => {
          scene.getWorldQuaternion(sceneQ);
          return sceneQ.clone().invert().multiply(bone(n).getWorldQuaternion(Vq())).multiply(restW.get(san('DEF-' + n)).clone().invert());
        },
        legs = ['L', 'R'].map((s, i) => {
          const hip = rp('thigh.' + s), knee = rp('shin.' + s), ankle = rp('foot.' + s), toe = rp('toe.' + s), tb = rp('toe_bend.' + s); // prettier-ignore
          return { s, sx: i ? -1 : 1, hip, knee, ankle, toe, a: hip.distanceTo(knee), b: knee.distanceTo(ankle), rest: hip.distanceTo(ankle), up: knee.clone().sub(hip).normalize(), fore: ankle.clone().sub(knee).normalize(), foot: toe.clone().sub(ankle).normalize(), toeDir: tb.clone().sub(toe).normalize() };
        }),
        armsR = ['L', 'R'].map((s, i) => {
          const sh = rp('upper_arm.' + s), el = rp('forearm.' + s), wr = rp('hand.' + s), m1 = rp('f_middle.01.' + s), i1 = rp('f_index.01.' + s), p1 = rp('f_pinky.01.' + s),
            f0 = m1.clone().sub(wr).normalize(),
            palm = (hands[s] ? hands[s].palm.clone() : new T3.Vector3(-(i ? -1 : 1), 0, 0)).addScaledVector(f0, -(hands[s] ? hands[s].palm.dot(f0) : 0)).normalize(),
            across = new T3.Vector3().crossVectors(palm, f0).normalize(); // prettier-ignore
          if (across.dot(i1.clone().sub(p1)) < 0) across.negate(); // toward the index: the thumb's side
          const C = wr.clone().lerp(m1, 0.55); // the palm's middle
          return { s, sx: i ? -1 : 1, sh, el, wr, a: sh.distanceTo(el), b: el.distanceTo(wr), up: el.clone().sub(sh).normalize(), fore: wr.clone().sub(el).normalize(), f0, palm, across, C, toC: C.clone().sub(wr) };
        }),
        P0 = rp('spine'),
        chest0 = rp('spine.003'),
        hipMid = legs[0].hip.clone().add(legs[1].hip).multiplyScalar(0.5),
        ks = () => k * (root.parent ? root.parent.scale.x : 1),
        basis = (x, y, z) => new T3.Quaternion().setFromRotationMatrix(new T3.Matrix4().makeBasis(x, y, z)),
        R0 = armsR.map(A => basis(A.f0, A.palm, new T3.Vector3().crossVectors(A.f0, A.palm))); // each hand's rest frame
      // a finger's last knuckle and its tip in the world (the tip: the last bone run on by 0.85 of the one before it)
      const fingerEnds = names => {
        const [b1, b2, b3] = names.map(n => bones[san(n)]);
        if (!b3) return [];
        const p2 = b2.getWorldPosition(Vv()),
          p3 = b3.getWorldPosition(Vv()),
          dir = Vv().set(0, 1, 0).applyQuaternion(b3.getWorldQuaternion(Vq()));
        return [p3, p3.clone().addScaledVector(dir, p3.distanceTo(p2) * 0.85)];
      };
      // the thing in the hand: sculpted, parented to the hand's bone where the grip puts it
      let prop = null;
      if (held) {
        const A = armsR[held.side],
          Hd = HOLD[held.object],
          c = A.C.clone().addScaledVector(A.palm, Hd.palm / k).addScaledVector(A.f0, Hd.along / k),
          // the thing's own frame: y its long axis, z out of the palm
          ys = Hd.axis === 'fingers' ? A.f0 : A.across,
          zs = A.palm,
          xs = new T3.Vector3().crossVectors(ys, zs).normalize(),
          q0 = basis(xs, ys, zs),
          hb = bone('hand.' + A.s),
          rw = restW.get(san('DEF-hand.' + A.s));
        prop = propMesh(T3, mat, held.object);
        prop.scale.setScalar(1 / k);
        prop.position.copy(c.clone().sub(A.wr).applyQuaternion(rw.clone().invert()));
        prop.quaternion.copy(rw.clone().invert().multiply(q0));
        prop.name = 'held-' + held.object;
        prop.traverse(n => n.isMesh && ((n.castShadow = n.receiveShadow = true), (n.frustumCulled = false)));
        hb.add(prop);
        A.prop = { c, q0, axis: ys.clone() };
        // the grip, closed once on the thing itself: each finger curls (in steps of its relaxed curl) until its tip or its
        // last knuckle comes to the thing's surface — the hand's own frame and the thing's never change, so neither does it
        A.grip = {};
        const H0 = hands[A.s];
        for (const f in HAND_CURL) {
          const F = H0 && H0[f];
          if (!F) continue;
          let best = Hd.grip[f],
            bestD = Infinity;
          for (let sc = 0; sc <= 6.001; sc += 0.05) {
            HAND_CURL[f].forEach((a, j) => {
              H0.Q.setFromAxisAngle(F.axis, a * sc);
              if (!j) H0.Q.multiply(F.close);
              setW(F.bones[j], H0.Q);
            });
            const d = Math.min(...fingerEnds(F.bones).map(q => propGap(held.object, prop.worldToLocal(q))));
            if (d < bestD) (bestD = d), (best = sc);
            if (d <= HOLD_GAP) {
              best = sc;
              break;
            }
          }
          A.grip[f] = best;
          F.bones.forEach(n => setW(n, Vq()));
        }
      }
      const H = sp.H,
        plan = walkSpec ? walkPlan(Object.assign({}, walkSpec, { track: legs.map(L => [L.ankle.x * k * (walkSpec.scale || 1), L.ankle.z * k * (walkSpec.scale || 1)]) }), H * (walkSpec.scale || 1)) : null;
      // a two-bone limb aimed at a target: the parent's world turn Dp, the bind directions, the wanted ones (and a twist
      // of the upper bone about its own axis) → the fixes (each bone's turn less its parent's) and the world turns
      const aimLimb = (Dp, u0, f0, u1, f1, twist) => {
        const Q1 = Vq().setFromUnitVectors(u0.clone().applyQuaternion(Dp), u1);
        if (twist) Q1.premultiply(Vq().setFromAxisAngle(u1, twist));
        const Wu = Q1.multiply(Dp),
          Q2 = Vq().setFromUnitVectors(f0.clone().applyQuaternion(Wu), f1),
          Wf = Q2.multiply(Wu.clone());
        return { fu: Dp.clone().invert().multiply(Wu), ff: Wu.clone().invert().multiply(Wf), Wu, Wf };
      };
      const setFix = (name, q) => fix.set(san('DEF-' + name), q);
      const E2 = new T3.Euler(),
        V = a => new T3.Vector3(a[0], a[1], a[2]);
      // the arm to a palm target with the hand turned to `Wh` (a world turn of the hand's rest frame), elbow toward the pole
      const armTo = (i, palmAt, Wh, pole) => {
        const A = armsR[i],
          Ds = delta('shoulder.' + A.s),
          S0 = rp('upper_arm.' + A.s),
          wrist = palmAt.clone().sub(A.toC.clone().applyQuaternion(Wh)),
          el = V(limbIK(S0.toArray(), wrist.toArray(), A.a, A.b, pole)),
          L = aimLimb(Ds, A.up, A.fore, el.clone().sub(S0).normalize(), wrist.clone().sub(el).normalize());
        setFix('upper_arm.' + A.s, L.fu);
        setFix('forearm.' + A.s, L.ff);
        // the hand's turn, half of its twist about the forearm given to the forearm's twist bone (no wrung wrist)
        const rel = L.Wf.clone().invert().multiply(Wh),
          ax = A.fore,
          p = rel.x * ax.x + rel.y * ax.y + rel.z * ax.z,
          tw = new T3.Quaternion(ax.x * p, ax.y * p, ax.z * p, rel.w);
        if (tw.lengthSq() < 1e-9) tw.set(0, 0, 0, 1);
        tw.normalize();
        const half = Vq().slerp(tw, 0.5),
          W1 = L.Wf.clone().multiply(half);
        setFix('forearm.' + A.s + '.001', half);
        setFix('hand.' + A.s, W1.invert().multiply(Wh));
        pose('upper_arm.' + A.s, 0, 0, 0);
        pose('forearm.' + A.s, 0, 0, 0);
        pose('forearm.' + A.s + '.001', 0, 0, 0);
        pose('hand.' + A.s, 0, 0, 0);
      };
      // a world turn that takes hand i's rest frame (fingers, palm) to the wanted directions
      const handTurn = (i, fingers, palm) => {
        const f = fingers.clone().normalize(),
          p = palm.clone().addScaledVector(f, -palm.dot(f)).normalize();
        return basis(f, p, new T3.Vector3().crossVectors(f, p)).multiply(R0[i].clone().invert());
      };
      const pelvisQ = Vq();
      B16 = {
        plan,
        held,
        prop,
        place,
        /** The pelvis and the legs at t; returns { walk, m (0…1 walking), dP } — the stance of the idle (w) is kept standing. */
        legs(t, I, w) {
          const m2r = 1 / ks(),
            W = plan ? walkAt(plan, t) : null,
            m = W ? W.moving : 0;
          let tilt = 0,
            yaw = 0,
            roll = w * 0.026,
            dP = new T3.Vector3(w * 0.016, 0, 0),
            targets,
            poles = [V([0, 0, 1]), V([0, 0, 1])],
            yaws = [0, 0],
            pitches = [0, 0],
            planted = [true, true];
          if (place && place.pose === 'sit') {
            // seated: the hips' joints over the seat (a cushion settles), the thighs forward, the feet on the floor
            const back = place.back != null;
            tilt = back ? -0.2 : -0.06;
            roll = 0;
            const hipY = (place.y + SIT.hip) * m2r + minY,
              want = new T3.Vector3(0, hipY, 0);
            pelvisQ.setFromEuler(E2.set(tilt, 0, 0));
            dP = want.sub(hipMid.clone().sub(P0).applyQuaternion(pelvisQ)).sub(P0);
            const fz = (Math.max(place.front || 0, legs[0].a * ks() * 0.9) + 0.06) * m2r; // the feet just past the knees
            targets = legs.map(L => new T3.Vector3(L.sx * 0.11 / k, L.ankle.y, fz));
            poles = [V([0.1, 0.5, 1]), V([-0.1, 0.5, 1])];
          } else if (place && place.pose === 'lean') {
            // leaning back on an edge: the seat of the hips against it, a little under its top, the body inclined back
            // from the heels (the feet well forward, the legs long and straight down to them), the weight on the heels and
            // on the hands behind
            tilt = -LEAN.tilt;
            roll = w * 0.008;
            const fz = LEAN.feet * m2r,
              hz = (place.edge + LEAN.seat) * m2r,
              reach = 0.97 * (legs[0].a + legs[0].b),
              legY = legs[0].ankle.y + Math.sqrt(Math.max(0, reach * reach - (fz - hz) ** 2)),
              hipY = Math.min(hipMid.y - 0.05 * m2r, (place.y - LEAN.under) * m2r + minY, legY),
              want = new T3.Vector3(0, hipY, hz);
            pelvisQ.setFromEuler(E2.set(tilt, 0, 0));
            dP = want.sub(hipMid.clone().sub(P0).applyQuaternion(pelvisQ)).sub(P0);
            dP.x += w * 0.006;
            targets = legs.map(L => new T3.Vector3(L.ankle.x, L.ankle.y, fz));
          } else {
            // standing or walking: the feet where the walk put them on the floor (at rest: where they stand)
            const th = W ? W.heading : 0,
              c = Math.cos(th),
              sn = Math.sin(th);
            targets = legs.map((L, f) => {
              if (!W) return L.ankle.clone();
              const F = W.feet[f],
                dx = F.x - W.pos[0],
                dz = F.z - W.pos[1];
              yaws[f] = angDiff(th, F.yaw);
              pitches[f] = F.pitch;
              planted[f] = F.swing < 0;
              return new T3.Vector3((dx * c - dz * sn) * m2r, L.ankle.y + F.lift * m2r, (dx * sn + dz * c) * m2r);
            });
            if (W) {
              const zl = (targets[0].z - targets[1].z) * ks(),
                lift = (W.feet[1].lift - W.feet[0].lift) / 0.06;
              yaw = -0.16 * clamp(zl / Math.max(0.2, plan.l), -1, 1);
              roll = roll * (1 - m) + 0.045 * clamp(lift, -1, 1) * m;
              tilt = 0.05 * m;
              dP.x = dP.x * (1 - m) + (0.022 * clamp(-lift, -1, 1) * m) / k;
              poles = yaws.map(a => V([Math.sin(a), 0, Math.cos(a)]));
            }
            pelvisQ.setFromEuler(E2.set(tilt, yaw, roll));
            // the hips come down as far as the planted feet need to be reached (a walk's bob), and a little in the stride
            let drop = 0.012 * m / k;
            legs.forEach((L, f) => {
              if (!planted[f] && W && W.feet[f].swing >= 0) return;
              const hj = P0.clone().add(dP).add(L.hip.clone().sub(P0).applyQuaternion(pelvisQ)),
                A = targets[f],
                h2 = (hj.x - A.x) ** 2 + (hj.z - A.z) ** 2,
                Lm = Math.max(L.rest, 0.975 * (L.a + L.b));
              if (h2 < Lm * Lm) drop = Math.max(drop, hj.y - A.y - Math.sqrt(Lm * Lm - h2));
              else drop = Math.max(drop, hj.y - A.y);
            });
            dP.y -= drop;
          }
          pose('spine', tilt, yaw, roll);
          bone('spine').position.copy(hips0).add(dP);
          legs.forEach((L, f) => {
            const hj = P0.clone().add(dP).add(L.hip.clone().sub(P0).applyQuaternion(pelvisQ)),
              A = targets[f],
              kn = V(limbIK(hj.toArray(), A.toArray(), L.a, L.b, poles[f].toArray())),
              Lf = aimLimb(pelvisQ, L.up, L.fore, kn.clone().sub(hj).normalize(), A.clone().sub(kn).normalize(), place ? 0 : yaws[f] * 0.6);
            setFix('thigh.' + L.s, Lf.fu);
            setFix('shin.' + L.s, Lf.ff);
            pose('thigh.' + L.s, 0, 0, 0);
            pose('shin.' + L.s, 0, 0, 0);
            // the foot flat on the floor (turned with its yaw), pitched as the step rolls it; the toes stay down
            const want = L.foot.clone().applyAxisAngle(V([1, 0, 0]), -pitches[f]).applyAxisAngle(V([0, 1, 0]), yaws[f]),
              Wft = Vq().setFromUnitVectors(L.foot.clone().applyQuaternion(Lf.Wf), want).multiply(Lf.Wf);
            setFix('foot.' + L.s, Lf.Wf.clone().invert().multiply(Wft));
            pose('foot.' + L.s, 0, 0, 0);
            if (pitches[f] < 0) {
              const flat = L.toeDir.clone().applyAxisAngle(V([0, 1, 0]), yaws[f]),
                Wt = Vq().setFromUnitVectors(L.toeDir.clone().applyQuaternion(Wft), flat).multiply(Wft);
              setFix('toe.' + L.s, Wft.clone().invert().multiply(Wt));
            } else fix.delete(san('DEF-toe.' + L.s));
            pose('toe.' + L.s, 0, 0, 0);
          });
          return { W, m, dP };
        },
        /** The spine above the pelvis: a seat reclines it, a lean sets it back a little, a walk turns the chest against the hips. */
        spine(W, m) {
          if (place && place.pose === 'sit') return { s1: place.back != null ? 0.06 : 0.1, s3: 0.03, yaw: 0 };
          if (place && place.pose === 'lean') return { s1: -LEAN.trunk, s3: -LEAN.trunk * 0.5, yaw: 0 };
          return { s1: -0.02 * m, s3: 0, yaw: W ? 0.1 * clamp(((W.feet[0].z - W.feet[1].z) * Math.cos(W.heading) + (W.feet[0].x - W.feet[1].x) * Math.sin(W.heading)) / Math.max(0.2, plan.l), -1, 1) * m : 0 };
        },
        /** Arm i when this stage drives it (a held thing, a hand on the thigh or on the edge behind): posed, true; else false. */
        arm(i, t, I, legsNow) {
          const A = armsR[i],
            Dc = delta('spine.003'),
            chestNow = rp('spine.003'),
            inChest = v => chestNow.clone().add(v.clone().sub(chest0).applyQuaternion(Dc));
          if (held && held.side === i) {
            const Hd = HOLD[held.object],
              cr = Hd.carry,
              sx = A.sx,
              Bv = a => V([-sx * a[0], a[1], a[2]]).normalize(),
              // a microphone: its grille just in front of the lips (below the eyes), the handle down and forward from there
              target = cr.mouth
                ? inChest(V([0, eyeMid.y + cr.mouth[1] / k, eyeMid.z + cr.mouth[2] / k]).addScaledVector(Bv(cr.dir), -cr.grille / k))
                : inChest(A.sh.clone().add(V([-sx * cr.at[0], cr.at[1], cr.at[2]]).multiplyScalar(1 / k))),
              dir = Bv(cr.dir).applyQuaternion(Dc),
              faceN = Bv(cr.face).applyQuaternion(Dc),
              // the thing's own frame now (y its axis, z out of the palm) → the hand's turn through the grip's fixed relation
              zs = faceN.clone().addScaledVector(dir, -faceN.dot(dir)).normalize(),
              q1 = basis(new T3.Vector3().crossVectors(dir, zs).normalize(), dir, zs),
              Wh = q1.multiply(A.prop.q0.clone().invert()),
              palmAt = target.clone().sub(A.prop.c.clone().sub(A.C).applyQuaternion(Wh)),
              wob = 0.006 / k;
            palmAt.x += driftAt(t, seed, 410 + i, 0.6) * wob;
            palmAt.y += (driftAt(t, seed, 420 + i, 0.5) * wob) + I.br * 0.002 / k;
            armTo(i, palmAt, Wh, cr.pole ? [sx * cr.pole[0], cr.pole[1], cr.pole[2]] : [sx * 0.75, -0.55, -0.35]);
            handPose(hands, A.s, i, I, setW, f => (A.grip[f] != null ? A.grip[f] : Hd.grip[f]));
            return true;
          }
          if (place && place.pose === 'sit' && legsNow) {
            // the hand rests on the thigh, a little above the knee, the fingers along it and turned in
            const L = legs[i],
              hj = P0.clone().add(legsNow.dP).add(L.hip.clone().sub(P0).applyQuaternion(pelvisQ)),
              kn = rp('shin.' + L.s),
              along = kn.clone().sub(hj).normalize(),
              up = V([0, 1, 0]).addScaledVector(along, -along.y).normalize(),
              palmAt = hj.clone().lerp(kn, 0.62).addScaledVector(up, 0.085 / k).add(V([-A.sx * 0.025 / k, 0, 0])),
              fingers = along.clone().add(V([-A.sx * 0.45, -0.25, 0])).normalize(),
              Wh = handTurn(i, fingers, up.clone().negate());
            armTo(i, palmAt, Wh, [A.sx * 0.6, -0.3, -0.7]);
            handPose(hands, A.s, i, I, setW, f => (f === 'thumb' ? 0.8 : 0.75));
            return true;
          }
          if (place && place.pose === 'lean') {
            // the hands on the edge behind, beside the hips, the fingers over it
            const m2r = 1 / ks(),
              edgeY = place.y * m2r + minY,
              palmAt = V([A.sx * 0.26 * m2r, edgeY + 0.025 * m2r, (place.edge - 0.13) * m2r]), // back on the top: the weight on it, the elbow behind
              Wh = handTurn(i, V([A.sx * 0.3, -0.25, 1]), V([0, -1, 0]));
            armTo(i, palmAt, Wh, [A.sx * 0.15, -0.2, -1]);
            handPose(hands, A.s, i, I, setW, 1.1);
            return true;
          }
          return false;
        },
        /** A walk's arm swing for arm i: the arm forward as the other foot is, back as it is behind, as fast as she walks. */
        bones: {
          feet: [bone('foot.L'), bone('foot.R')],
          toes: [bone('toe.L'), bone('toe.R')],
          tips: ['L', 'R'].map(s => ['index', 'middle', 'ring', 'pinky'].map(f => bone(`f_${f}.03.${s}`))),
        },
        /**
         * A skirt over a body that walks, sits or leans: how many of the legs' points (the skin's and the tights', the
         * thighs and the shins) come out through the cloth now, and how far — each point skinned as it is drawn, against
         * the skirt's own skinned rings at its height and angle (3 mm of slack). → { skin, tights, worst (m) } or null.
         */
        skirtThrough() {
          if (!skirtSwing) return null;
          const sk = skirtSwing.mesh,
            RR = 28,
            MS2 = 64,
            v = Vv();
          root.updateMatrixWorld(true);
          const world = (m, i) => {
            v.fromBufferAttribute(m.geometry.attributes.position, i);
            m.applyBoneTransform(i, v);
            return v.applyMatrix4(m.matrixWorld).clone();
          };
          [sk, parts.skin, parts.pants].forEach(m => m && m.skeleton && m.skeleton.update());
          const rings = [];
          for (let j = 0; j <= RR; j++) {
            const pts = [];
            for (let i = 0; i < MS2; i++) pts.push(world(sk, j * (MS2 + 1) + i));
            const c = pts.reduce((a, q) => a.add(q), Vv()).multiplyScalar(1 / MS2);
            rings.push({ c, r: pts.map(q => Math.hypot(q.x - c.x, q.z - c.z)), a: pts.map(q => Math.atan2(q.x - c.x, q.z - c.z)) });
          }
          const radiusAt = (R2, ang) => {
            let best = 0,
              bd = 9;
            R2.a.forEach((a, i) => {
              const d = Math.abs(Math.atan2(Math.sin(ang - a), Math.cos(ang - a)));
              if (d < bd) (bd = d), (best = i);
            });
            return R2.r[best];
          };
          const out = { skin: 0, tights: 0, worst: 0 };
          for (const [m, kindOf] of [[parts.skin, 'skin'], [parts.pants, 'tights']]) {
            if (!m || !m.skeleton) continue;
            const idx = m.geometry.attributes.skinIndex,
              wt = m.geometry.attributes.skinWeight,
              legBone = m.skeleton.bones.map(b => /DEF-(thigh|shin)/.test(b.name));
            for (let i = 0; i < m.geometry.attributes.position.count; i++) {
              let top = 0,
                tw = -1;
              for (let c = 0; c < 4; c++) if (wt.getComponent(i, c) > tw) (tw = wt.getComponent(i, c)), (top = idx.getComponent(i, c));
              if (!legBone[top]) continue;
              const q = world(m, i);
              if (q.y > rings[0].c.y - 0.04 || q.y < rings[RR].c.y + 0.02) continue;
              let j = 0;
              while (j < RR - 1 && rings[j + 1].c.y > q.y) j++;
              const A = rings[j],
                B = rings[j + 1],
                u = clamp((A.c.y - q.y) / Math.max(1e-6, A.c.y - B.c.y)),
                cx = A.c.x + (B.c.x - A.c.x) * u,
                cz = A.c.z + (B.c.z - A.c.z) * u,
                ang = Math.atan2(q.x - cx, q.z - cz),
                r = radiusAt(A, ang) * (1 - u) + radiusAt(B, ang) * u,
                over = Math.hypot(q.x - cx, q.z - cz) - r - 0.003;
              if (over > 0) {
                out[kindOf]++;
                const fwd = Math.cos(ang - (ctx.place ? ctx.place.turn || 0 : 0)) > 0 ? 'front' : 'back';
                out[fwd] = (out[fwd] || 0) + 1;
                if (over > out.worst) (out.worst = over), (out.at = [+(rings[0].c.y - q.y).toFixed(3), fwd]);
              }
            }
          }
          out.worst = +out.worst.toFixed(4);
          return out;
        },
        /** The held hand's fingertips' gaps to the thing's surface now (m; < 0 inside it): index, middle, ring, little. */
        tipGaps() {
          if (!held || !prop) return [];
          const S2 = ['L', 'R'][held.side];
          return ['index', 'middle', 'ring', 'pinky'].map(f => {
            const ends = fingerEnds([1, 2, 3].map(j => `DEF-f_${f}.0${j}.${S2}`));
            return ends.length ? propGap(held.object, prop.worldToLocal(ends[1])) : null;
          });
        },
        /** The held hand's palm (its middle, as the grip measured it at rest) in the world now. */
        palmAt() {
          const A = armsR[held ? held.side : 1],
            hb = bone('hand.' + A.s).updateWorldMatrix(true, false) || bone('hand.' + A.s),
            local = A.C.clone().sub(A.wr).applyQuaternion(restW.get(san('DEF-hand.' + A.s)).clone().invert());
          return hb.localToWorld(local);
        },
        swing(i, W, m) {
          if (!W || m < 1e-3) return 0;
          const th = W.heading,
            z = f => (W.feet[f].x - W.pos[0]) * Math.sin(th) + (W.feet[f].z - W.pos[1]) * Math.cos(th),
            v = clamp((z(1 - i) - z(i)) / Math.max(0.2, plan.l * 1.1), -1, 1) * m;
          return v > 0 ? 0.3 * v : 0.2 * v;
        },
      };
      root.userData.stage16 = B16;
    }
    return {
      root,
      head: { node: anchor, at: [0, 0, 0], span: topY - chinY },
      walk: B16 ? B16.plan : null,
      update(t, env) {
        const F2 = faceAt(face, t),
          U = vitWeights(F2.weights);
        for (const m of morphed) {
          const inf = m.morphTargetInfluences,
            dict = m.morphTargetDictionary;
          for (const u in dict) inf[dict[u]] = U[u] || 0;
        }
        const I = idleAt(t, seed, F2.talking, F2.inhale),
          br = I.br,
          w = I.weight,
          nz = R.noise,
          live = 1 + F2.talking * 1.6,
          cl = skirtSwing ? clothAt(t, seed, { drop: skirtSwing.drop, spin: ctx.spin }) : null,
          wob = (q, s2) => (nz ? (nz.n1(t * s2, seed + q) - 0.5) * 2 : Math.sin(t * s2 + q));
        if (cl) clothSet(skirtSwing.mesh, cl), (clothInfo.skirt = { x: +cl.x.toFixed(5), flare: +cl.flare.toFixed(5), twist: +cl.twist.toFixed(5) });
        // the stance: the hips slide over the standing leg and drop on the free side, the spine bends back above them
        // (stage 16: a walk, a seat or a lean put the pelvis and the legs where they go, by IK)
        const L16 = B16 && (B16.plan || B16.place) ? B16.legs(t, I, w) : null;
        if (!L16) {
          pose('spine', 0, 0, w * 0.026);
          bone('spine').position.set(hips0.x + w * 0.016, hips0.y, hips0.z);
          for (const [s, sx] of [['L', 1], ['R', -1]]) {
            const free = Math.max(0, -sx * w);
            pose('thigh.' + s, -free * 0.035, 0, -w * 0.026);
            pose('shin.' + s, free * 0.06, 0, 0);
          }
          pose('spine.002', -br * 0.009, 0, -w * 0.016);
          pose('spine.003', -br * 0.013, 0, -w * 0.008);
        } else {
          const sp16 = B16.spine(L16.W, L16.m),
            ws = B16.place ? 0 : w * (1 - L16.m);
          pose('spine.001', sp16.s1, sp16.yaw * 0.4, 0);
          pose('spine.002', -br * 0.009, sp16.yaw * 0.3, -ws * 0.016);
          pose('spine.003', -br * 0.013 + sp16.s3, sp16.yaw * 0.3, -ws * 0.008);
        }
        const G = face.gestures && face.gestures.length ? gestureAt(face.gestures, t) : null;
        for (const [s, sx, i] of [['L', 1, 0], ['R', -1, 1]]) {
          let g = G ? G[i] : null;
          const sw = L16 && B16.plan ? B16.swing(i, L16.W, L16.m) : 0;
          if (sw) {
            const gw = g ? g.w : 0;
            g = Object.assign({ lift: 0, bend: 0, out: 0, turn: 0, open: 0, point: 0, count: 0, flick: 0, wave: 0, w: 0, kind: null, fingers: { thumb: 1, index: 1, middle: 1, ring: 1, pinky: 1 } }, g || {});
            g.lift += sw * (1 - gw);
            g.bend += Math.abs(sw) * 0.35 * (1 - gw);
            g.w = Math.max(gw, 1e-3);
          }
          const shrug = g ? sx * ARM.shrug * g.out : 0;
          if (B16) {
            pose('shoulder.' + s, I.shoulder[i] * 0.012, 0, sx * (br * 0.028 + I.shoulder[i] * 0.012) + shrug);
            if (B16.arm(i, t, I, L16)) continue;
          }
          const hq = arms.aim(i, g);
          pose('shoulder.' + s, I.shoulder[i] * 0.012, 0, sx * (br * 0.028 + I.shoulder[i] * 0.012) + shrug);
          pose('upper_arm.' + s, 0.02 + br * 0.006 + I.arm[i] * 0.025, 0, sx * (0.012 + w * sx * 0.006));
          pose('forearm.' + s, -(0.05 + I.elbow[i] * 0.04), 0, 0);
          pose('hand.' + s, I.wrist[i] * 0.05, I.wrist[i] * 0.08, sx * 0.04, hq);
          handPose(hands, s, i, I, setW, g && g.w > 0 ? f => g.fingers[f] : 1);
        }
        const nod = F2.head.nod + wob(1, 0.35) * 0.025 * live,
          turn = F2.head.turn + wob(2, 0.22) * 0.05,
          tilt = F2.head.tilt + wob(3, 0.27) * 0.02 * live;
        for (const n of ['spine.004', 'spine.005']) pose(n, nod * 0.3, turn * 0.33, tilt * 0.33);
        pose('spine.006', nod * 0.4, turn * 0.34, tilt * 0.34);
        // the creases: each joint's bend now, off its rest angle (creaseAt), into the person's uniform
        if (creaseRest) {
          const U = REAL.creaseU(creaseId).value,
            amt = creaseAt(creasePairs.map(([a, b], k) => (k >= 4 ? 0 : jointBend(T3, bone(a), bone(b), creaseRest[k]))));
          for (let k = 0; k < 6; k++) U[k + 1] = amt[k];
          clothInfo.crease = amt.map(x => +x.toFixed(4));
        }
        // the eyes: the gaze, its saccades, the pupils (eyeDriver)
        if (env && env.cam) {
          root.updateWorldMatrix(true, true);
          gaze(eyes, t, env);
        }
      },
    };
  }
  /** Whether a cast person is built on the MakeHuman mesh: the asset is embedded, and the options do not ask for the sculpt. */
  const useMakeHuman = o => !(o && (o.body === 'sculpt' || o.base === 'sculpt' || o.base === 'stylized')) && !!(REAL.gltf && REAL.gltf.parsed && REAL.gltf.parsed[MH_FILE]);

  /** An animal: { root, update, head }. */
  /**
   * An animal watching the speaker (stage 17; options.watch = { subject, plan } — realistic.js writes it in a shot with a
   * speaking person): → a function (t, env, from) → { yaw, pitch, look, away, ears } — the head's turn toward the speaker's
   * head (radians, in the animal's frame: + yaw to its left, + pitch up), the look-aways and ear flicks of styles/_world.js
   * watchAt laid over it. The direction is measured whenever the pose has the world (env.heads) and kept for the poses
   * that do not (the coat's swing recomputes the past without it). `from` gives the head pivot in the animal's root frame.
   */
  function watcher(o, root) {
    const W = o && o.watch && o.watch.plan && REAL.world ? o.watch : null;
    if (!W) return null;
    let dir = null;
    return (t, env, from) => {
      if (env && env.heads) {
        const p = env.heads(W.subject);
        if (p) {
          root.updateWorldMatrix(true, false);
          const q = root.worldToLocal(p.clone()).sub(from);
          dir = [Math.atan2(q.x, q.z), Math.atan2(q.y, Math.hypot(q.x, q.z))];
        }
      }
      const A = REAL.world.watchAt(W.plan, t),
        yaw = (dir ? clamp(dir[0], -1.1, 1.1) * A.look : 0) + A.away[0],
        pitch = (dir ? clamp(dir[1], -0.45, 0.45) * A.look : 0) + A.away[1],
        out = { subject: W.subject, look: +A.look.toFixed(4), yaw: +yaw.toFixed(4), pitch: +pitch.toFixed(4), ears: A.ears.map(v => +v.toFixed(4)), toward: dir ? dir.map(v => +v.toFixed(4)) : null };
      root.userData.watch = out;
      return out;
    };
  }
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
    const seed = (ctx.idleSeed = Math.floor(rng() * 1e5)),
      eyes = [],
      lids = [];
    for (const sx of [1, -1]) {
      const e = REAL.eyeball(T3, mat, A.eyes.r, A.eyes.color, seed, { iris: A.eyes.iris, pupil: A.eyes.pupil, glint: 0.1, sclera: '#3a2a22' });
      e.position.set(A.eyes.at[0] * sx, A.eyes.at[1], A.eyes.at[2]).sub(hpos);
      if (A.eyes.turn) e.rotation.y = A.eyes.turn * sx;
      if (A.eyes.slit && e.userData.pupil) e.userData.pupil.scale.x = A.eyes.slit;
      e.userData.rest = e.rotation.y;
      hp.add(e);
      eyes.push(e);
      // lids: an upper and a lower shell round the eyeball, their margins dark (pigmented rims); the upper one blinks
      const lg = new T3.Group(),
        lidMat = mat('skin', { color: A.eyes.lid, roughness: 0.45 }),
        lr = A.eyes.r * 1.1,
        shell = (a0, a1) => {
          const l = new T3.Mesh(new T3.SphereGeometry(lr, 28, 10, 0, PI * 2, a0, a1), lidMat);
          l.castShadow = false;
          lg.add(l);
          return l;
        },
        up = shell(0, 1.2),
        lo = shell(1.98, PI - 1.98);
      lg.position.copy(e.position);
      lg.rotation.y = e.rotation.y;
      hp.add(lg);
      lids.push(up);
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
    const happy = o.mood === 'happy',
      watch = watcher(o, root);
    return {
      root,
      head: { node: hp, at: [A.focus[0], A.focus[1] - A.headPivot[1], A.focus[2] - A.headPivot[2]], span: A.height * (kind === 'horse' ? 0.35 : 0.42) },
      update(t, env) {
        const br = Math.sin(t * (kind === 'cat' ? 1.6 : 1.2));
        body.scale.set(1 + br * 0.008, 1 + br * 0.006, 1);
        const nz = R.noise,
          wob = (k, s2) => (nz ? (nz.n1(t * s2, seed + k) - 0.5) * 2 : Math.sin(t * s2 + k));
        if (watch) {
          // watching the speaker: the head turns to it (its own wander smaller), the nod follows the speaker's height
          const V = watch(t, env, hp.position),
            calm = 1 - 0.65 * V.look;
          hp.rotation.set(wob(1, 0.25) * 0.06 * calm - V.pitch * 0.85, wob(2, 0.2) * 0.22 * calm + V.yaw * 0.85, wob(3, 0.3) * 0.05 + V.yaw * 0.06);
        } else hp.rotation.set(wob(1, 0.25) * 0.06 + (kind === 'dog' ? Math.max(0, Math.sin(t * 0.9)) ** 8 * 0.05 : 0), wob(2, 0.2) * 0.22, wob(3, 0.3) * 0.05);
        if (tail) {
          if (kind === 'dog') tail.rotation.set(-0.5, Math.sin(t * (happy ? 13 : 3.2)) * (happy ? 0.55 : 0.18), 0);
          else tail.rotation.set(0.05, Math.sin(t * 1.1) * 0.2 + wob(4, 0.6) * 0.15, 0);
        }
        const cyc = (t + 1.7 + (seed % 13) * 0.2) % 4.1,
          bl = cyc < 0.15 ? Math.sin((cyc / 0.15) * PI) * 0.92 : 0;
        for (const l of lids) l.rotation.x = bl * 0.82;
        for (const e of eyes) {
          if (env && env.cam && e.userData.look) e.userData.look(env.cam, env.key);
        }
      },
    };
  }

  // ── licensed animal models (tools/animal_import.py → assets/animals/<name>.glb + .json, embedded by build.py) ──
  // The dog, the cat and the horse play assets/animals/<kind>.glb when build.py embedded it (`options.model` names another
  // file: the Fox test), and their sculpture above when not. The sidecar (`reely-animal/1`) says how to stand the file up
  // (scale, ground, centre, facing) and which bones and shapekeys are the Reel channels: head neck jaw ears eyes eyelids
  // tail breath. Everything is a function of the scene time: a clip by AnimationMixer.setTime, the channels' offsets on top.
  const ANIMAL_ROLES = ['idle', 'walk', 'look'];
  const animalFile = name => 'animals/' + name + '.glb';
  const embeddedModels = () => (typeof window !== 'undefined' && window.__MODELS__) || {};
  /** The model an animal plays, or null (the sculpture): { file, meta, gltf }. options.body: 'sculpt' keeps the sculpture. */
  function animalModel(kind, o) {
    if (o && o.body === 'sculpt') return null;
    const file = animalFile((o && o.model) || kind),
      e = embeddedModels()[file],
      g = REAL.gltf && REAL.gltf.parsed && REAL.gltf.parsed[file];
    return e && e.animal && g ? { file, meta: e.animal, gltf: g } : null;
  }
  /** The model's height (metres) when it is embedded — the frame is built on it — else the sculpture's. */
  const animalHeight = (kind, o) => {
    const e = embeddedModels()[animalFile((o && o.model) || kind)];
    return !(o && o.body === 'sculpt') && e && e.animal ? e.animal.height : animalParts(kind, {}).height;
  };
  /**
   * Which clip an animal plays: { role, clip, at } — `clip` the name in the file (the role: tools/animal_import.py renamed
   * it), `at` a held moment (seconds) or null (it loops at the scene time); null: no clip, the channels breathe on their
   * own. pose: 'idle' (default) · 'walk' · 'look' · the source clip's name · [clip, seconds]. Throws on a clip the model
   * does not have. Pure.
   */
  function animalClip(meta, pose) {
    const clips = (meta && meta.clips) || {},
      [want, at] = Array.isArray(pose) ? pose : [pose, null];
    if (want == null || want === 'idle') return clips.idle ? { role: 'idle', clip: 'idle', at: null } : null;
    const role = ANIMAL_ROLES.includes(want) ? want : Object.keys(clips).find(r => clips[r].from === want);
    if (!role || !clips[role]) {
      const have = Object.keys(clips).map(r => `${r} (${clips[r].from})`);
      throw new Error(`animal ${meta && meta.name}: options.pose ${JSON.stringify(want)} — the model has ${have.join(', ') || 'no clips (it breathes on its channels)'}`);
    }
    return { role, clip: role, at: at == null ? null : +at };
  }
  /** The ears' twitch 0…1 at t: [left, right]. Now and then (seeded, a slot of 2.9 s holds at most one) one ear flicks
   * back and returns in a quarter second; now and then both. Pure. */
  function earTwitch(t, seed) {
    const slot = 2.9,
      k0 = Math.floor(t / slot),
      out = [0, 0];
    for (let k = k0 - 1; k <= k0; k++) {
      if (hash(seed + 11, k) > 0.55) continue;
      const c = k * slot + 0.3 + hash(seed + 12, k) * 2.2,
        d = t - c,
        v = d < 0 || d > 0.28 ? 0 : Math.sin((d / 0.28) * PI) ** 0.7,
        h = hash(seed + 13, k),
        sides = h < 0.4 ? [0] : h < 0.8 ? [1] : [0, 1];
      for (const s of sides) out[s] = Math.max(out[s], v);
    }
    return out;
  }
  /** The coat tint a model is multiplied by: a coat name of the kind (golden, tabby, bay …), a hex colour, or null. Pure. */
  const coatTint = (kind, coat) => (typeof coat === 'string' ? colour(coat, COATS[kind] || {}, null) : null);
  /** The channels' offsets at t, in the animal's own frame (x across, y up, z forward; radians): { head: [nod, turn, tilt],
   * neck, tail: [lift, sway], ears: [l, r], blink, breath }. `live` 1 with no clip (the idle is all procedural), less
   * over a clip (a small life on top of it). Pure. */
  function animalChannels(kind, t, seed, mood, live) {
    const nz = R.noise,
      wob = (k, s2) => (nz ? (nz.n1(t * s2, seed + k) - 0.5) * 2 : Math.sin(t * s2 + k)),
      happy = mood === 'happy',
      br = Math.sin(t * (kind === 'cat' ? 1.6 : kind === 'horse' ? 0.9 : 1.2)),
      ears = earTwitch(t, seed);
    return {
      head: [wob(1, 0.25) * 0.07 * live, wob(2, 0.2) * 0.25 * live, wob(3, 0.3) * 0.05 * live],
      neck: [wob(4, 0.18) * 0.03 * live, wob(5, 0.15) * 0.08 * live, 0],
      tail: [0.05 * live, (kind === 'dog' ? Math.sin(t * (happy ? 13 : 3.2)) * (happy ? 0.5 : 0.14) : Math.sin(t * 1.1) * 0.18 + wob(6, 0.6) * 0.12) * Math.max(live, kind === 'dog' && happy ? 1 : 0)],
      ears,
      blink: slotBlinkAt(t, seed),
      breath: br * 0.014 * Math.max(live, 0.5),
    };
  }

  /** The texture's pixels, read once per image at build (never per frame): (u, v) → [r, g, b] 0…1, or null. */
  const pixelReaders = new WeakMap();
  function texReader(map) {
    const img = map && map.image;
    if (!img || typeof document === 'undefined') return null;
    if (pixelReaders.has(img)) return pixelReaders.get(img);
    const w = img.width,
      h = img.height,
      cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    const c2 = cv.getContext('2d', { willReadFrequently: true });
    c2.drawImage(img, 0, 0);
    const px = c2.getImageData(0, 0, w, h).data,
      lin = v => (v / 255) ** 2.2,
      fn = (u, v) => {
        const x = Math.min(w - 1, Math.max(0, Math.floor((((u % 1) + 1) % 1) * w))),
          y = Math.min(h - 1, Math.max(0, Math.floor((((v % 1) + 1) % 1) * h))), // glTF: v down from the top (flipY false)
          i = (y * w + x) * 4;
        return [lin(px[i]), lin(px[i + 1]), lin(px[i + 2])];
      };
    pixelReaders.set(img, fn);
    return fn;
  }

  /**
   * A coat over a skinned model: its triangles split by the bone that carries most of their weight, each part regrown as
   * a static surface in that bone's frame (metres) and groomed there, so the coat rides the bone. Strand colours are the
   * model's texture under them × the tint. Returns the number of parts groomed.
   */
  function furOnModel(T3, ctx, scene, spec, tint, mask) {
    const parts = new Map(), // bone → { pos: [], col: [], tri: [] , ix: Map }
      v = new T3.Vector3(),
      tc = tint ? hexRGB(tint).map(c => (c / 255) ** 2.2) : [1, 1, 1];
    scene.updateMatrixWorld(true);
    const meshes = [];
    scene.traverse(n => n.isSkinnedMesh && meshes.push(n));
    for (const m of meshes) {
      const G0 = m.geometry,
        P = G0.attributes.position,
        SI = G0.attributes.skinIndex,
        SW = G0.attributes.skinWeight,
        UV = G0.attributes.uv,
        I = G0.index ? G0.index.array : Uint32Array.from({ length: P.count }, (_, i) => i),
        mm = Array.isArray(m.material) ? m.material[0] : m.material,
        read = texReader(mm && mm.map),
        base = mm && mm.color ? [mm.color.r, mm.color.g, mm.color.b] : [1, 1, 1],
        world = [];
      for (let i = 0; i < P.count; i++) {
        m.getVertexPosition(i, v);
        v.applyMatrix4(m.matrixWorld);
        world.push([v.x, v.y, v.z]);
      }
      for (let f = 0; f < I.length; f += 3) {
        const w = new Map();
        for (let c = 0; c < 3; c++) for (let j = 0; j < 4; j++) {
          const b = SI.getComponent(I[f + c], j), x = SW.getComponent(I[f + c], j); // prettier-ignore
          if (x > 0) w.set(b, (w.get(b) || 0) + x);
        }
        let best = -1, bw = -1; // prettier-ignore
        for (const [b, x] of [...w.entries()].sort((a, c) => a[0] - c[0])) if (x > bw) (bw = x), (best = b);
        if (best < 0) continue;
        const bone = m.skeleton.bones[best],
          key = bone.uuid;
        if (!parts.has(key)) parts.set(key, { bone, pos: [], col: [], tri: [], ix: new Map() });
        const p = parts.get(key);
        for (let c = 0; c < 3; c++) {
          const vi = I[f + c],
            id = m.id + ':' + vi;
          if (!p.ix.has(id)) {
            p.ix.set(id, p.pos.length / 3);
            p.pos.push(...world[vi]);
            const tx = read && UV ? read(UV.getX(vi), UV.getY(vi)) : [1, 1, 1];
            p.col.push(tx[0] * base[0] * tc[0], tx[1] * base[1] * tc[1], tx[2] * base[2] * tc[2]);
          }
          p.tri.push(p.ix.get(id));
        }
      }
    }
    let n = 0;
    const bp = new T3.Vector3(),
      bq = new T3.Quaternion(),
      bs = new T3.Vector3(),
      inv = new T3.Quaternion();
    for (const p of [...parts.values()].sort((a, b) => (a.bone.name < b.bone.name ? -1 : a.bone.name > b.bone.name ? 1 : 0))) {
      if (p.tri.length < 9) continue; // a sliver of a joint: its neighbours' coat covers it
      p.bone.matrixWorld.decompose(bp, bq, bs);
      inv.copy(bq).invert();
      const pos = new Float32Array(p.pos.length);
      for (let i = 0; i < p.pos.length; i += 3) {
        v.set(p.pos[i] - bp.x, p.pos[i + 1] - bp.y, p.pos[i + 2] - bp.z).applyQuaternion(inv);
        pos[i] = v.x;
        pos[i + 1] = v.y;
        pos[i + 2] = v.z;
      }
      const g = new T3.BufferGeometry();
      g.setAttribute('position', new T3.BufferAttribute(pos, 3));
      g.setAttribute('color', new T3.BufferAttribute(new Float32Array(p.col), 3));
      g.setIndex(p.tri);
      g.computeVertexNormals();
      const base = new T3.Mesh(g, new T3.MeshBasicMaterial()),
        hm = ctx.hair(base, Object.assign({}, spec, { seed: spec.seed + n, region: mask ? (x, y, z) => mask(p.bone, x, y, z) : () => 1 }));
      if (!hm) continue;
      const holder = new T3.Group();
      holder.scale.set(1 / bs.x, 1 / bs.y, 1 / bs.z); // the coat in metres, whatever the bone's own scale
      holder.add(hm);
      holder.name = 'coat:' + p.bone.name;
      p.bone.add(holder);
      n++;
    }
    return n;
  }

  /** An animal played by its licensed model: { root, head, update }. */
  function buildModelAnimal(kind, ctx, M) {
    const { T3, o, rng } = ctx,
      meta = M.meta,
      g = M.gltf,
      scene = T3.SkeletonUtils ? T3.SkeletonUtils.clone(g.scene) : g.scene.clone(true),
      root = new T3.Group(),
      fix = new T3.Group(),
      s = meta.scale || 1,
      tint = coatTint(kind, o.coat) || coatTint(kind, o.color),
      seed = (ctx.idleSeed = Math.floor(rng() * 1e5)),
      morphMeshes = [];
    scene.scale.multiplyScalar(s);
    scene.position.set(-meta.center[0], -meta.ground, -meta.center[1]);
    fix.rotation.y = meta.facing || 0;
    fix.add(scene);
    root.add(fix);
    scene.traverse(n => {
      if (!n.isMesh) return;
      n.castShadow = n.receiveShadow = true;
      n.frustumCulled = false; // a skinned mesh's bounds are its bind pose's
      const tr = m => {
        const c = m.clone();
        if (tint) c.color.multiply(new T3.Color(c.map ? mixHex('#ffffff', tint, 0.75) : tint));
        if (c.roughness != null) c.roughness = Math.max(c.roughness, 0.55);
        return c;
      };
      n.material = Array.isArray(n.material) ? n.material.map(tr) : tr(n.material);
      if (n.morphTargetDictionary) morphMeshes.push(n);
    });
    root.updateMatrixWorld(true);
    // the channels: bones by the sidecar's names (three sanitises node names), each with its rest pose and its parent's
    // rest frame in the animal's frame — an offset about the animal's axes becomes the bone's own: L' = (P⁻¹ Δ P) L
    const san = n => (T3.PropertyBinding ? T3.PropertyBinding.sanitizeNodeName(n) : n),
      ch = meta.channels || {},
      bonesOf = c => ((ch[c] && ch[c].bones) || []).map(n => scene.getObjectByName(san(n))).filter(Boolean),
      keysOf = c => (ch[c] && ch[c].shapekeys) || [],
      rq = new T3.Quaternion(),
      rest = new Map(),
      track = b => {
        if (!b || rest.has(b)) return b;
        const P = b.parent ? b.parent.getWorldQuaternion(new T3.Quaternion()) : new T3.Quaternion();
        rest.set(b, { q: b.quaternion.clone(), P, Pi: P.clone().invert() });
        return b;
      },
      B = {};
    for (const c of ['head', 'neck', 'jaw', 'ears', 'eyes', 'eyelids', 'tail', 'breath']) B[c] = bonesOf(c).map(track);
    const turn = (b, x, y, z) => {
      const r = rest.get(b);
      if (!r || (!x && !y && !z)) return;
      rq.setFromEuler(new T3.Euler(x, y, z, 'YXZ'));
      b.quaternion.premultiply(rq.premultiply(r.Pi).multiply(r.P)); // P⁻¹ Δ P, then onto the bone
    };
    const setMorph = (name, w) => {
      for (const m of morphMeshes) {
        const i = m.morphTargetDictionary[name];
        if (i != null) m.morphTargetInfluences[i] = w;
      }
    };
    // the clip: a role of the sidecar at the scene time (looping), or a held moment; none: the channels alone
    const pick = animalClip(meta, o.pose),
      clip = pick && (g.animations || []).find(a => a.name === pick.clip),
      mixer = clip ? new T3.AnimationMixer(scene) : null;
    if (pick && !clip) throw new Error(`animal ${meta.name}: the file has no clip "${pick.clip}" — import it again with tools/animal_import.py`);
    if (mixer) mixer.clipAction(clip).play();
    const live = clip ? 0.25 : 1;
    // the coat: a groom over the model, unless it is hairless (a sphynx) or options.fur is false
    const COAT = { dog: { length: 0.03, width: 0.0016, gd: 4200, density: 1 }, cat: { length: 0.02, width: 0.0012, gd: 5000, density: 1 }, horse: { length: 0.01, width: 0.001, gd: 2500, density: 0.6 } }[kind],
      lenK = typeof o.coat === 'number' ? o.coat : 1,
      eyesAt = B.eyes.map(b => b.getWorldPosition(new T3.Vector3())),
      eyeR = meta.height * 0.04;
    let furred = 0;
    if (!meta.hairless && o.fur !== false && strandsOn(ctx)) {
      const w = new T3.Vector3(),
        mask = eyesAt.length
          ? (bone, x, y, z) => {
              w.set(x, y, z).applyQuaternion(bone.getWorldQuaternion(new T3.Quaternion())).add(bone.getWorldPosition(new T3.Vector3()));
              return eyesAt.some(e => e.distanceTo(w) < eyeR) ? 0 : 1;
            }
          : null;
      furred = furOnModel(T3, ctx, scene, { style: 'fur-short', color: 'surface', tip: '#f6efe4', length: COAT.length * lenK, density: COAT.density, width: COAT.width, gd: COAT.gd, comb: [0, -0.6, -1], seed: 31 }, tint, mask);
    }
    const headBone = B.head[0] || null,
      hs = headBone ? headBone.getWorldScale(new T3.Vector3()).y : 1,
      watch = watcher(o, root),
      headAt = headBone ? root.worldToLocal(headBone.getWorldPosition(new T3.Vector3())) : new T3.Vector3(0, meta.height * 0.8, 0);
    return {
      root,
      model: { file: M.file, clip: pick && pick.clip, furred },
      head: headBone ? { node: headBone, at: [0, 0, 0], span: (meta.height * (kind === 'horse' ? 0.35 : 0.42)) / hs } : null,
      update(t, env) {
        for (const [b, r] of rest) b.quaternion.copy(r.q);
        if (mixer) mixer.setTime(pick.at != null ? pick.at : Math.max(0, t));
        const C = animalChannels(kind, t, seed, o.mood, live);
        if (watch) {
          // watching the speaker (stage 17): the neck takes a third of the turn, the head the rest; an ear flicks on a
          // stressed word
          const V = watch(t, env, headAt),
            calm = 1 - 0.65 * V.look;
          C.head = [C.head[0] * calm - V.pitch * 0.6, C.head[1] * calm + V.yaw * 0.6, C.head[2]];
          C.neck = [C.neck[0] * calm - V.pitch * 0.3, C.neck[1] * calm + V.yaw * 0.3 * Math.max(1, B.neck.length), 0];
          C.ears = [Math.max(C.ears[0], V.ears[0]), Math.max(C.ears[1], V.ears[1])];
        }
        B.head.forEach(b => turn(b, C.head[0], C.head[1], C.head[2]));
        B.neck.forEach(b => turn(b, C.neck[0], C.neck[1] / Math.max(1, B.neck.length), 0));
        B.tail.forEach((b, i) => turn(b, C.tail[0], C.tail[1] * (0.6 + i * 0.25), 0));
        B.ears.forEach((b, i) => turn(b, -C.ears[i] * 0.5, 0, (i ? -1 : 1) * C.ears[i] * 0.35));
        B.eyelids.forEach(b => turn(b, C.blink * 0.6, 0, 0));
        B.breath.forEach(b => turn(b, -C.breath, 0, 0));
        for (const k of keysOf('eyelids')) setMorph(k, C.blink);
        for (const k of keysOf('breath')) setMorph(k, 0.5 + C.breath * 30);
      },
    };
  }

  // ── the stylized people: the Quaternius Universal Base Characters (CC0; tools/stylized.py → assets/stylized/) ──────
  // `man` / `woman` with options.base: 'stylized'. A game-ready body (≈ 13 k triangles, a 65-joint humanoid rig, a T pose,
  // no clips and no blendshapes): the arms are lowered here, the idle is procedural (breath, weight shift, head turn), the
  // clothes are the wardrobe's outfits painted over the body by bone region (the cloth a few millimetres proud of the skin,
  // its relief smoothed), the hair is a piece of the pack's hair set riding the head bone, tinted to the hair colour.
  const STY_FILE = n => `stylized/${n}.glb`,
    STY_HAIR_FILE = 'stylized/hair.glb',
    STY_MEMBERS = ['man', 'woman'],
    STY_HAIRS = ['short', 'long', 'bun', 'buzz', 'bald'];
  /** The hair-set piece a style puts on a member (null: bald). Pure. */
  const styHairPiece = (kind, style) => {
    const P = { short: 'Hair_SimpleParted', long: 'Hair_Long', bun: 'Hair_Buns', buzz: kind === 'woman' ? 'Hair_BuzzedFemale' : 'Hair_Buzzed', bald: null };
    return style in P ? P[style] : kind === 'woman' ? P.long : P.short;
  };
  // the rig's bones by region
  const STY_BONES = {
    torso: ['spine_01', 'spine_02', 'spine_03', 'clavicle_l', 'clavicle_r'],
    upper: ['upperarm_l', 'upperarm_r'],
    lower: ['lowerarm_l', 'lowerarm_r'],
    hips: ['root', 'pelvis'],
    thigh: ['thigh_l', 'thigh_r'],
    calf: ['calf_l', 'calf_r'],
    feet: ['foot_l', 'foot_r', 'ball_l', 'ball_r', 'ball_leaf_l', 'ball_leaf_r'],
  };
  /**
   * An outfit (humanSpec's) → the four painted regions { top, bottom, legs, shoes }: each { bones, color, pattern, accent }
   * (bones: the rig's bones whose weight paints it; empty: not worn). The top wins over the bottom over the legs; shoes
   * win over all. Pure.
   */
  function styRegions(of, mesh = true) {
    const B = STY_BONES,
      long = of.sleeves !== 'short',
      top = [...B.torso, ...B.upper, ...(long ? B.lower : []), ...(of.coat ? B.hips : [])];
    const R0 = (bones, color, pattern, accent) => ({ bones, color, pattern: pattern || 'plain', accent: accent || of.accent || '#ece6da' });
    if (of.dress) {
      const hem = mesh ? B.hips : of.skirt === 'mini' ? B.hips : of.skirt === 'midi' ? [...B.hips, ...B.thigh, ...B.calf] : [...B.hips, ...B.thigh];
      return { top: R0([...top, ...hem], of.top, of.pattern, of.accent), bottom: R0([], of.top), legs: R0([...B.thigh, ...B.calf], of.legs || '#2a2226'), shoes: R0(B.feet, of.shoes) };
    }
    if (of.skirt) {
      const hem = mesh ? B.hips : of.skirt === 'mini' ? B.hips : of.skirt === 'midi' ? [...B.hips, ...B.thigh, ...B.calf] : [...B.hips, ...B.thigh];
      return { top: R0(top, of.top, of.pattern, of.accent), bottom: R0(hem, of.skirtColor || of.bottom || '#2b3a5a'), legs: R0([...B.thigh, ...B.calf], of.legs || '#c9a58c'), shoes: R0(B.feet, of.shoes) };
    }
    return { top: R0(top, of.top, of.pattern, of.accent), bottom: R0([...B.hips, ...B.thigh, ...B.calf], of.bottom, of.bottomPattern), legs: R0([], of.bottom), shoes: R0(B.feet, of.shoes) };
  }
  /** Whether a cast person is the stylized body: asked for, a man or a woman, and build.py embedded it. */
  const useStylized = (kind, o) => !!(o && o.base === 'stylized') && STY_MEMBERS.includes(kind) && !!(REAL.gltf && REAL.gltf.parsed && REAL.gltf.parsed[STY_FILE(kind)]);

  /** A person on the stylized body: { root, update, head } — the same contract as buildVitruvian. */
  function buildStylized(kind, ctx) {
    const { T3, o, rng, S } = ctx,
      sp = humanSpec(kind, o),
      g = REAL.gltf.parsed[STY_FILE(kind)],
      hairG = REAL.gltf.parsed[STY_HAIR_FILE],
      info = ((g.parser && g.parser.json && g.parser.json.asset && g.parser.json.asset.extras) || {}).reely || {},
      hairInfo = ((hairG && hairG.parser && hairG.parser.json && hairG.parser.json.asset && hairG.parser.json.asset.extras) || {}).reely || {},
      scene = T3.SkeletonUtils ? T3.SkeletonUtils.clone(g.scene) : g.scene.clone(true),
      seed = (ctx.idleSeed = Math.floor(rng() * 1e5)),
      root = new T3.Group(),
      rig = new T3.Group();
    rig.add(scene);
    rig.updateMatrixWorld(true);
    const parts = {},
      bones = {};
    scene.traverse(n => {
      if (n.isBone) bones[n.name] = n;
      if (!n.isMesh) return;
      parts[String((n.material && n.material.name) || '').replace(/^reely-/, '')] = n;
      n.castShadow = n.receiveShadow = true;
      n.frustumCulled = false;
    });
    if (!parts.body || !parts.body.isSkinnedMesh) throw new Error(`${STY_FILE(kind)}: no skinned body — run tools/stylized.py again`);
    const restL = new Map(),
      restW = new Map();
    for (const n in bones) {
      restL.set(n, bones[n].quaternion.clone());
      restW.set(n, bones[n].getWorldQuaternion(new T3.Quaternion()));
    }
    const wp = n => bones[n].getWorldPosition(new T3.Vector3());
    // the rest pose's extent: the body's points where the bind pose puts them
    const body = parts.body;
    body.geometry = body.geometry.clone(); // a clone shares the parsed geometry: each person paints their own regions
    const bg = body.geometry,
      pos = bg.attributes.position,
      v = new T3.Vector3();
    let minY = Infinity,
      maxY = -Infinity;
    for (let i = 0; i < pos.count; i += 3) {
      v.fromBufferAttribute(pos, i);
      body.applyBoneTransform(i, v);
      body.localToWorld(v);
      minY = Math.min(minY, v.y);
      maxY = Math.max(maxY, v.y);
    }
    // ── the clothes: each vertex's weight in the four regions (a vec4 attribute), painted in the body's shader
    const of = sp.outfit,
      regs = styRegions(of),
      order = ['top', 'bottom', 'legs', 'shoes'],
      sk = body.skeleton.bones,
      inRegion = order.map(r => new Set(regs[r].bones.map(n => sk.indexOf(bones[n])).filter(i => i >= 0))),
      sidx = bg.attributes.skinIndex,
      swt = bg.attributes.skinWeight,
      garm = new Float32Array(pos.count * 4);
    for (let i = 0; i < pos.count; i++)
      for (let c = 0; c < 4; c++) {
        const b = sidx.getComponent(i, c),
          w = swt.getComponent(i, c);
        for (let r = 0; r < 4; r++) if (inRegion[r].has(b)) garm[i * 4 + r] += w;
      }
    bg.setAttribute('garm', new T3.BufferAttribute(garm, 4));
    // a dress or a skirt: a mesh of rings hung from the waist on the body's own outline (skirtRings), skinned to the pelvis
    // and the thighs so the hem follows the legs; the legs under it are painted as tights
    const skirted = of.dress || of.skirt;
    if (skirted && bones.pelvis && bones.thigh_l && bones.thigh_r && bones.calf_l && bones.foot_l) {
      const hem = SKIRTS[of.skirt] || SKIRTS.knee,
        wq = n => bones[n].getWorldPosition(new T3.Vector3()),
        pl = wq('thigh_l'),
        pr = wq('thigh_r'),
        cx = (pl.x + pr.x) / 2,
        cz = (pl.z + pr.z) / 2,
        knee = wq('calf_l').y,
        ankle = wq('foot_l').y,
        crotch = lerp(pl.y, knee, 0.18),
        waist = bones.spine_01 ? lerp(wq('pelvis').y, wq('spine_01').y, 1.3) : wq('pelvis').y + 0.1,
        hemY = hemAt(hem, crotch, knee, ankle),
        BIN = 0.01,
        bins = new Map();
      const skI = body.geometry.attributes.skinIndex,
        skW = body.geometry.attributes.skinWeight,
        trunk = new Set(sk.map((b, i) => (/pelvis|spine|thigh|calf|butt|hip/i.test(b.name) ? i : -1)).filter(i => i >= 0));
      for (let i = 0; i < pos.count; i += 2) {
        // only the trunk and the legs shape the skirt: a hand hanging at the hip would balloon it
        let top = 0,
          wmax = -1;
        for (let k = 0; k < 4; k++) if (skW.getComponent(i, k) > wmax) (wmax = skW.getComponent(i, k)), (top = skI.getComponent(i, k));
        if (!trunk.has(top)) continue;
        v.fromBufferAttribute(pos, i);
        body.applyBoneTransform(i, v);
        body.localToWorld(v);
        if (v.y > waist + 0.02 || v.y < hemY - 0.02 || Math.abs(v.x - cx) > 0.32) continue;
        const kk = Math.round(v.y / BIN),
          b = bins.get(kk) || { rx: 0, zf: 0, zb: 0 };
        b.rx = Math.max(b.rx, Math.abs(v.x - cx));
        b.zf = Math.max(b.zf, v.z - cz);
        b.zb = Math.max(b.zb, cz - v.z);
        (b.pts = b.pts || []).push(v.x - cx, v.z - cz);
        bins.set(kk, b);
      }
      // a hip is squarer than an ellipse: grow each bin's ellipse until it holds every point of the bin (the diagonals)
      for (const b of bins.values()) {
        let e = 1;
        for (let i = 0; i < b.pts.length; i += 2) {
          const dz = b.pts[i + 1];
          e = Math.max(e, Math.hypot(b.pts[i] / Math.max(b.rx, 1e-3), dz / Math.max(dz >= 0 ? b.zf : b.zb, 1e-3)));
        }
        b.rx *= e;
        b.zf *= e;
        b.zb *= e;
        b.pts = null;
      }
      const RN = 24,
        MS = 56,
        rings = skirtRings(y => bins.get(Math.round(y / BIN)) || null, waist, hemY, RN, 0.014, 0.05 + 0.03 * Math.max(0, hem - 1)),
        iP = sk.indexOf(bones.pelvis),
        iL = sk.indexOf(bones.thigh_l),
        iR = sk.indexOf(bones.thigh_r),
        sideL = Math.sign(pl.x - cx) || 1,
        nv = (RN + 1) * (MS + 1),
        P = new Float32Array(nv * 3),
        UV = new Float32Array(nv * 2),
        SI = new Uint16Array(nv * 4),
        SW = new Float32Array(nv * 4),
        MSW = clothMorphs(nv);
      for (let j = 0; j <= RN; j++) {
        const r = rings[j];
        for (let i = 0; i <= MS; i++) {
          const a = (i / MS) * Math.PI * 2,
            fold = 1 + 0.03 * r.t * Math.sin(a * 11 + seed) + 0.015 * r.t * Math.sin(a * 5 + 1.3),
            ca = Math.cos(a),
            x = cx + r.rx * Math.sin(a) * fold,
            n = j * (MS + 1) + i;
          const z = cz + (ca >= 0 ? r.zf : r.zb) * ca * fold;
          v.set(x, r.y, z);
          body.worldToLocal(v);
          P.set([v.x, v.y, v.z], n * 3);
          clothMorph(MSW, n, r.t, x - cx, z - cz, (dx, dz) => {
            const q = new T3.Vector3(x + dx, r.y, z + dz);
            body.worldToLocal(q);
            return [q.x - v.x, q.y - v.y, q.z - v.z];
          });
          UV.set([i / MS, 1 - r.t], n * 2);
          const leg = sm(0.12, 0.85, r.t),
            wl = sm(-0.05, 0.05, (x - cx) * sideL);
          SI.set([iP, iL, iR, 0], n * 4);
          SW.set([1 - leg, leg * wl, leg * (1 - wl), 0], n * 4);
        }
      }
      const ix = [];
      for (let j = 0; j < RN; j++)
        for (let i = 0; i < MS; i++) {
          const a = j * (MS + 1) + i,
            b = a + MS + 1;
          ix.push(a, b, a + 1, a + 1, b, b + 1);
        }
      const sg = new T3.BufferGeometry();
      sg.setAttribute('position', new T3.BufferAttribute(P, 3));
      sg.setAttribute('uv', new T3.BufferAttribute(UV, 2));
      sg.setAttribute('skinIndex', new T3.BufferAttribute(SI, 4));
      sg.setAttribute('skinWeight', new T3.BufferAttribute(SW, 4));
      sg.setIndex(ix);
      sg.computeVertexNormals();
      clothGeometry(T3, sg, MSW);
      const col = of.dress ? of.top : of.skirtColor || of.bottom || '#2b3a5a',
        pat = of.dress ? of.pattern : of.skirtColor ? null : of.bottomPattern,
        sm2 = new T3.MeshStandardMaterial({ color: '#ffffff', roughness: 0.86, side: T3.DoubleSide });
      if (pat && pat !== 'plain' && typeof document !== 'undefined') sm2.map = patternTex(T3, pat, col, of.accent || mixHex(col, '#ffffff', 0.7), 3);
      else sm2.color.set(col);
      const skirt = new T3.SkinnedMesh(sg, sm2);
      skirt.name = 'skirt';
      skirt.castShadow = skirt.receiveShadow = true;
      skirt.frustumCulled = false;
      body.parent.add(skirt);
      skirt.position.copy(body.position);
      skirt.quaternion.copy(body.quaternion);
      skirt.scale.copy(body.scale);
      skirt.updateMatrixWorld(true);
      skirt.bind(body.skeleton, body.bindMatrix);
      skirt.updateMorphTargets();
      parts.skirt = skirt;
      parts.skirtDrop = waist - hemY;
    }
    const lin = hex => new T3.Color(hex),
      toneK = o.tone != null && info.skin ? (() => {
        const a = lin(sp.skin),
          b = lin(info.skin);
        return new T3.Vector3(a.r / Math.max(1e-3, b.r), a.g / Math.max(1e-3, b.g), a.b / Math.max(1e-3, b.b));
      })() : new T3.Vector3(1, 1, 1),
      tex = r => patternTex(T3, regs[r].pattern, regs[r].color, regs[r].accent, 1),
      U = {
        uTop: { value: tex('top') },
        uBot: { value: tex('bottom') },
        uLegs: { value: lin(regs.legs.color) },
        uShoes: { value: lin(regs.shoes.color) },
        uTone: { value: toneK },
        uInflate: { value: 0.007 },
        uSkinLum: { value: 0.3 },
      };
    const bm = body.material.clone();
    bm.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 garm;\nvarying vec4 vGarm;\nvarying vec3 vBind;\nuniform float uInflate;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGarm = garm;\nvBind = position;\ntransformed += objectNormal * uInflate * clamp(garm.x + garm.y + garm.z + garm.w, 0.0, 1.0);');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec4 vGarm;\nvarying vec3 vBind;\nuniform sampler2D uTop;\nuniform sampler2D uBot;\nuniform vec3 uLegs;\nuniform vec3 uShoes;\nuniform vec3 uTone;\nuniform float uSkinLum;')
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
          vec4 gw = smoothstep(vec4(0.42), vec4(0.58), vGarm);
          float cShoe = gw.w, cTop = gw.x * (1.0 - cShoe), cBot = gw.y * (1.0 - gw.x) * (1.0 - cShoe), cLeg = gw.z * (1.0 - gw.x) * (1.0 - gw.y) * (1.0 - cShoe);
          float clothK = clamp(cTop + cBot + cLeg + cShoe, 0.0, 1.0);
          vec2 fuv = vec2(atan(vBind.x, vBind.z) * 0.16, vBind.y) / 0.32;
          float fold = mix(1.0, clamp(dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114)) / uSkinLum, 0.8, 1.15), 0.12);
          vec4 hemD = abs(vGarm - 0.5);
          float hem = 1.0 - smoothstep(0.0, 0.05, min(min(hemD.x, hemD.y), hemD.w));
          vec3 cloth = (texture2D(uTop, fuv).rgb * cTop + texture2D(uBot, fuv * 1.7).rgb * cBot + uLegs * cLeg + uShoes * cShoe) / max(clothK, 1e-3) * fold * (1.0 - 0.38 * hem);
          diffuseColor.rgb = mix(diffuseColor.rgb * uTone, cloth, clothK);`
        )
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.86, clothK);')
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(mix(normal, nonPerturbedNormal, clothK * 0.95));');
    };
    bm.customProgramCacheKey = () => 'reely-stylized-body';
    body.material = bm;
    // ── hair and brows: the grey hair textures × the hair colour (their mean is ≈ 0.27 linear)
    const hairTint = lin(sp.hair.color).multiplyScalar(1 / 0.27);
    if (parts.brows) {
      parts.brows.material = parts.brows.material.clone();
      parts.brows.material.color.copy(hairTint);
    }
    // ── the head: a frame on the Head bone whose axes are the world's at rest
    const headBone = bones.Head,
      headPos = wp('Head'),
      onHead = new T3.Group();
    onHead.quaternion.copy(restW.get('Head')).invert();
    headBone.add(onHead);
    const pieces = [styHairPiece(kind, sp.hair.style), o.beard === true || o.beard === 'full' ? 'Hair_Beard' : null].filter(Boolean);
    for (const name of pieces) {
      const src = hairG && hairG.scene.getObjectByName(name);
      if (!src) continue;
      const home = (hairInfo.pieces || {})[name] || kind,
        hh = (hairInfo.heads || {})[home] || [headPos.x, headPos.y, headPos.z],
        piece = src.clone(true);
      piece.position.set(-hh[0], -hh[1], -hh[2]);
      piece.traverse(n => {
        if (!n.isMesh) return;
        n.material = n.material.clone();
        n.material.color.copy(hairTint);
        n.castShadow = n.receiveShadow = true;
        n.frustumCulled = false;
      });
      onHead.add(piece);
    }
    // the eyes and the face's measures, from the eye mesh at rest
    let eyeY = 0,
      eyeZ = -Infinity,
      ne = 0;
    if (parts.eyes) {
      const ep = parts.eyes.geometry.attributes.position;
      for (let i = 0; i < ep.count; i++) {
        v.fromBufferAttribute(ep, i);
        if (parts.eyes.isSkinnedMesh) parts.eyes.applyBoneTransform(i, v);
        parts.eyes.localToWorld(v);
        eyeY += v.y;
        eyeZ = Math.max(eyeZ, v.z);
        ne++;
      }
      eyeY /= ne;
    } else (eyeY = headPos.y + 0.09), (eyeZ = headPos.z + 0.09);
    const topY = maxY - headPos.y,
      eyeL = eyeY - headPos.y,
      chinY = eyeL - 0.122 * clamp((topY - eyeL) / 0.115, 0.7, 1.2),
      anchor = new T3.Object3D();
    anchor.position.set(0, eyeL - 0.035, eyeZ - headPos.z - 0.03);
    onHead.add(anchor);
    // the person stands on y = 0 at their height
    const k = sp.H / (maxY - minY);
    rig.position.y = -minY;
    root.scale.setScalar(k);
    root.add(rig);
    // ── posing: a rotation about the world's axes at rest, composed in each bone's own frame; `fix` lowers the arms
    const Qt = new T3.Quaternion(),
      Qi = new T3.Quaternion(),
      E = new T3.Euler(),
      fix = new Map();
    const setW = (n, Qw) => {
      const b = bones[n];
      if (!b) return;
      const rw = restW.get(n);
      Qi.copy(rw).invert();
      b.quaternion.copy(restL.get(n)).multiply(Qi).multiply(Qw).multiply(rw);
    };
    const pose = (n, x, y, z, q) => {
      E.set(x, y, z);
      Qt.setFromEuler(E);
      if (q) Qt.premultiply(q); // a gesture's turn of the hand (armRig)
      const f = fix.get(n);
      if (f) Qt.multiply(f);
      setW(n, Qt);
    };
    // a skirt flares at the hip: the arms hang a little wider so the hands fall beside it, not through it
    const spread = of.dress || of.skirt ? [0.3, 0.32] : [0.26, 0.1];
    const arms = armRig(
      T3,
      fix,
      [['l', 1], ['r', -1]].map(([s, sx]) => {
        const a = wp('upperarm_' + s),
          b = wp('lowerarm_' + s),
          c = wp('hand_' + s);
        return { upper: 'upperarm_' + s, fore: 'lowerarm_' + s, sx, bindUp: b.clone().sub(a).normalize(), bindFore: c.clone().sub(b).normalize(), restUp: new T3.Vector3(sx * spread[0], -1, -0.03).normalize(), restFore: new T3.Vector3(sx * spread[1], -1, 0.2).normalize() };
      })
    );
    // the hands at rest: the fingers curl toward the palm, a little more at each knuckle and toward the little finger (in
    // the T pose the palms face down and the fingers point out along ±x, so the curl is a turn about z); the thumb folds in
    const CURL = { thumb: [0.1, 0.18, 0.15], index: [0.18, 0.32, 0.24], middle: [0.24, 0.4, 0.3], ring: [0.3, 0.46, 0.34], pinky: [0.36, 0.52, 0.38] },
      Qc = new T3.Quaternion(),
      Z = new T3.Vector3(0, 0, 1);
    const curlHands = (I, G) =>
      [['l', 1, 0], ['r', -1, 1]].forEach(([s, sx, i]) => {
        for (const f in CURL)
          CURL[f].forEach((a, j) => {
            const n = `${f}_0${j + 1}_${s}`,
              sc = G && G[i].w > 0 ? G[i].fingers[f] : 1, // a gesture's fingers (stage 14): straight, relaxed or a fist
              m = I ? I.hand(i, FINGERS[f]) * (j ? 0.7 : 1) * Math.min(1, sc) : 0;
            if (bones[n]) setW(n, Qc.setFromAxisAngle(Z, -sx * (a * sc * (o.curl == null ? 1 : clamp(o.curl, 0, 2)) + m)));
          });
      });
    // the hands act the say only when asked (gestures: 'auto'): the stylized body has no face to act with
    const acting = o.gestures === 'auto' ? actingOf({ gestures: 'auto', emotion: false }, S, seed) : null,
      plan = acting && acting.gestures;
    if (plan && plan.length) root.userData.acting = { gestures: plan, emotions: null };
    curlHands(null);
    const pelvis0 = bones.pelvis.position.clone();
    root.userData.body = { hips: bones.pelvis, chest: bones.spine_03, shoulders: [bones.upperarm_l, bones.upperarm_r], hands: ['l', 'r'].map(s => ['hand', 'middle_01', 'middle_02', 'middle_03'].map(n => bones[n + '_' + s])) };
    root.userData.stylized = { member: kind, height: sp.H, scale: k, hair: pieces };
    return {
      root,
      head: { node: anchor, at: [0, 0, 0], span: topY - chinY },
      update(t) {
        // the same idle as the realistic cast (idleAt): the stance, the breath, the shoulders, the arms, the fingers
        const I = idleAt(t, seed, 0),
          br = I.br,
          w = I.weight,
          nz = R.noise,
          wob = (q, s2) => (nz ? (nz.n1(t * s2, seed + q) - 0.5) * 2 : Math.sin(t * s2 + q));
        pose('pelvis', 0, 0, w * 0.026);
        bones.pelvis.position.set(pelvis0.x + w * 0.016, pelvis0.y, pelvis0.z);
        if (parts.skirt && parts.skirtDrop != null) {
          // the skirt swings on the hips (clothAt), the same spring as the realistic cast's
          const cl = clothAt(t, seed, { drop: parts.skirtDrop, spin: ctx.spin });
          clothSet(parts.skirt, cl);
          root.userData.cloth = { garments: [], sleeves: 0, want: 0, crease: null, skirt: { x: +cl.x.toFixed(5), flare: +cl.flare.toFixed(5), twist: +cl.twist.toFixed(5) } };
        }
        for (const [s, sx] of [['l', 1], ['r', -1]]) {
          const free = Math.max(0, -sx * w);
          pose('thigh_' + s, -free * 0.035, 0, -w * 0.026);
          pose('calf_' + s, free * 0.06, 0, 0);
        }
        pose('spine_02', -br * 0.009, 0, -w * 0.016);
        pose('spine_03', -br * 0.013, 0, -w * 0.008);
        const G = plan && plan.length ? gestureAt(plan, t) : null;
        for (const [s, sx, i] of [['l', 1, 0], ['r', -1, 1]]) {
          const g = G ? G[i] : null,
            hq = arms.aim(i, g),
            shrug = g ? sx * ARM.shrug * g.out : 0;
          pose('clavicle_' + s, I.shoulder[i] * 0.012, 0, sx * (br * 0.028 + I.shoulder[i] * 0.012) + shrug);
          pose('upperarm_' + s, 0.02 + br * 0.006 + I.arm[i] * 0.025, 0, sx * (0.012 + w * sx * 0.006));
          pose('lowerarm_' + s, -I.elbow[i] * 0.04, 0, 0);
          pose('hand_' + s, I.wrist[i] * 0.05, I.wrist[i] * 0.08, 0, hq);
        }
        curlHands(I, G);
        const nod = wob(1, 0.35) * 0.025,
          turn = wob(2, 0.22) * 0.05,
          tilt = wob(3, 0.27) * 0.02;
        pose('neck_01', nod * 0.5, turn * 0.45, tilt * 0.45);
        pose('Head', nod * 0.5, turn * 0.55, tilt * 0.55);
      },
    };
  }

  // ── the catalog ─────────────────────────────────────────────────────────
  const HUMAN_OPTS = 'options: { tone, age, build, muscle, ethnicity, detail, hair, outfit, eyes, lips: true (speaks the say), act: \'auto\' (expressions, gestures and emotion from the say), gestures, emotion, face, gaze, walk: { from: \'left\' | \'right\' | [x, z], to, at, speed, face } (walks into the shot), pose: \'sit\' | \'lean\' (the set\'s seat or edge; seat, lean: a height), hold: \'phone\' | \'cup\' | \'mic\' | { object, hand }, shape: { width, jaw, nose, length } (−1…1: the Vitruvian face\'s proportions), likeness: true (//@likeness: tone, hair, eyes and shape measured from a photo, with consent), base: \'makehuman\' | \'sculpt\' | \'stylized\' (man, woman: the Quaternius game body — tone, hair, beard, outfit, curl; a dress or skirt is a hung mesh; no face rig) }';
  const human = (name, about) =>
    REAL.subject(name, {
      about: `${about}; the CC0 Vitruvian body (its rigify skeleton, ARKit 52 + viseme blendshapes, scanned skin, shirt and pants; MakeHuman's with base: 'makehuman'). ${HUMAN_OPTS}`,
      height: humanSpec(name, {}).H,
      wide: 0.42,
      cast: true,
      sizeOf: o => humanSpec(name, o || {}).H,
      focusOf: o => [0, +(humanSpec(name, o || {}).H * 0.9).toFixed(3), 0.1], // the eyes
      build: ctx => (useStylized(name, ctx.o) ? buildStylized(name, ctx) : useVitruvian(name, ctx.o) ? buildVitruvian(name, ctx) : useMakeHuman(ctx.o) ? buildMakeHuman(name, ctx) : buildHuman(name, ctx)), // Vitruvian, else MakeHuman, when build.py embedded them
    });
  human('man', 'a man in his thirties, standing: shirt, trousers, short hair, light stubble');
  human('woman', 'a woman in her thirties, standing: a dress, long hair');
  human('elder', 'an older man in his seventies: a coat, white hair, a lined face');
  human('child', 'a child of about eight: a T-shirt and jeans, a bob of dark hair');
  const animal = (name, about) => {
    const A = animalParts(name, {});
    REAL.subject(name, {
      about,
      height: A.height,
      wide: A.wide,
      turn: A.turn,
      focus: A.focus,
      cast: true,
      sizeOf: o => animalHeight(name, o || {}), // a licensed model's own height when build.py embedded it
      focusOf: o => {
        const e = !(o && o.body === 'sculpt') && embeddedModels()[animalFile((o && o.model) || name)];
        return e && e.animal ? e.animal.focus : A.focus;
      },
      build: ctx => {
        const M = animalModel(name, ctx.o);
        return M ? buildModelAnimal(name, ctx, M) : buildAnimal(name, ctx);
      },
    });
  };
  animal('dog', 'a dog (a retriever) standing: short soft coat, floppy ears, wet nose, a tail that wags. options: { color: golden | black | chocolate | white | grey, eyes, mood: calm | happy } With assets/animals/dog.glb (tools/animal_import.py) the licensed model plays instead: options: { pose: idle | walk | look | a clip, coat: a coat name or #hex tint, mood, model: another assets/animals name, fur: false, body: sculpt }');
  animal('cat', 'a cat sitting upright, tail around its paws: slit pupils, a pink nose. options: { color: tabby | ginger | black | grey | white, eyes } With assets/animals/cat.glb (tools/animal_import.py) the licensed model plays instead: options: { pose: idle | walk | look | a clip, coat: a coat name or #hex tint, mood, model: another assets/animals name, fur: false, body: sculpt }');
  animal('horse', 'a horse standing in profile: sleek coat, dark mane and tail, a white star. options: { color: bay | chestnut | black | grey | white, eyes } With assets/animals/horse.glb (tools/animal_import.py) the licensed model plays instead: options: { pose: idle | walk | look | a clip, coat: a coat name or #hex tint, mood, model: another assets/animals name, fur: false, body: sculpt }');

  /** The closest of `names` to a misspelt `word` (an edit distance of at most a third of it), for a did-you-mean. */
  function nearName(word, names) {
    const d = (a, b) => {
      const m = Array.from({ length: b.length + 1 }, (_, j) => j);
      for (let i = 1; i <= a.length; i++) {
        let p = m[0];
        m[0] = i;
        for (let j = 1; j <= b.length; j++) {
          const q = m[j];
          m[j] = Math.min(m[j] + 1, m[j - 1] + 1, p + (a[i - 1] === b[j - 1] ? 0 : 1));
          p = q;
        }
      }
      return m[b.length];
    };
    const w = String(word).toLowerCase(),
      best = names.map(n => [d(w, n), n]).sort((a, b) => a[0] - b[0])[0];
    return best && best[0] <= Math.max(1, Math.ceil(w.length / 2.5)) ? best[1] : null;
  }
  const WALK_KEYS = ['from', 'to', 'at', 'speed', 'face', 'distance'];
  /** Stage 16's option checks of a person: walk, pose, seat, lean, hold. */
  function bodyProblems(o, name, where) {
    const out = [],
      dym = (v, list) => {
        const n = nearName(v, list);
        return n ? ` — did you mean '${n}'?` : '';
      },
      xz = v => Array.isArray(v) && (v.length === 2 || v.length === 3) && v.every(x => typeof x === 'number' && isFinite(x)),
      used = ['walk', 'hold'].filter(k => o[k] != null && o[k] !== false).concat(o.pose != null && o.pose !== 'stand' ? ['pose'] : []);
    if (used.length && (o.base === 'stylized' || o.base === 'makehuman' || o.base === 'sculpt' || o.body === 'sculpt' || o.body === 'makehuman'))
      out.push(`${where}: subject ${name} options.${used[0]}: walking, sitting, leaning and holding are the Vitruvian body's (stage 16) — leave out base / body, or let this person stand`);
    if (o.pose != null && !['stand', 'sit', 'lean'].includes(o.pose)) out.push(`${where}: subject ${name} options.pose "${o.pose}" — 'stand' (the default), 'sit' (on the set's seat) or 'lean' (back against the set's edge)${dym(o.pose, ['stand', 'sit', 'lean'])}`);
    if (o.seat != null) {
      if (o.pose !== 'sit') out.push(`${where}: subject ${name} options.seat goes with pose: 'sit' — the seat's height in metres where the set has none`);
      else if (!(typeof o.seat === 'number' && o.seat >= 0.25 && o.seat <= 0.95)) out.push(`${where}: subject ${name} options.seat — a seat's height in metres, 0.25…0.95 (the sofa 0.6, a chair 0.45, a bar stool 0.75)`);
    }
    if (o.lean != null) {
      if (o.pose !== 'lean') out.push(`${where}: subject ${name} options.lean goes with pose: 'lean' — the height of the edge behind the hips in metres`);
      else if (!(typeof o.lean === 'number' && o.lean >= 0.6 && o.lean <= 1.15)) out.push(`${where}: subject ${name} options.lean — the edge's height in metres, 0.6…1.15 (a bench top 0.93, a railing 1.0)`);
    }
    if (o.hold != null && o.hold !== false) {
      const h = o.hold,
        obj = typeof h === 'string' ? h : h && typeof h === 'object' && !Array.isArray(h) ? h.object : undefined;
      if (typeof h === 'object' && h && !Array.isArray(h)) for (const k of Object.keys(h)) if (!['object', 'hand'].includes(k)) out.push(`${where}: subject ${name} options.hold.${k} — a hold takes object and hand${dym(k, ['object', 'hand'])}`);
      if (!HOLD[obj]) out.push(`${where}: subject ${name} options.hold ${JSON.stringify(obj === undefined ? h : obj)} — ${Object.keys(HOLD).join(', ')}, or { object, hand: 'left' | 'right' }${obj ? dym(obj, Object.keys(HOLD)) : ''}`);
      if (typeof h === 'object' && h && h.hand != null && !(h.hand in HANDS)) out.push(`${where}: subject ${name} options.hold.hand "${h.hand}" — 'left' or 'right' (default: the hand that does not gesture)`);
    }
    if (o.walk != null && o.walk !== false) {
      const w = o.walk;
      if (o.pose === 'sit' || o.pose === 'lean') out.push(`${where}: subject ${name} options.walk: a walk ends standing — sit or lean in a scene of its own`);
      if (w !== true && w !== 'left' && w !== 'right' && !(w && typeof w === 'object' && !Array.isArray(w))) out.push(`${where}: subject ${name} options.walk — true, 'left', 'right' (in from that side) or { ${WALK_KEYS.join(', ')} }`);
      else if (typeof w === 'object') {
        for (const k of Object.keys(w)) if (!WALK_KEYS.includes(k)) out.push(`${where}: subject ${name} options.walk.${k} — a walk takes ${WALK_KEYS.join(', ')}${dym(k, WALK_KEYS)}`);
        if (w.from != null && w.from !== 'left' && w.from !== 'right' && !xz(w.from)) out.push(`${where}: subject ${name} options.walk.from — 'left', 'right' or a point of the floor [x, z] (m)`);
        if (w.to != null && !xz(w.to)) out.push(`${where}: subject ${name} options.walk.to — a point of the floor [x, z] (m); default: where the subject stands`);
        if (w.speed != null && !(typeof w.speed === 'number' && w.speed >= 0.4 && w.speed <= 2.2)) out.push(`${where}: subject ${name} options.walk.speed — metres a second, 0.4…2.2 (a stroll 0.9, the default 1.15, brisk 1.6)`);
        if (w.distance != null && !(typeof w.distance === 'number' && w.distance > 0.3 && w.distance <= 20)) out.push(`${where}: subject ${name} options.walk.distance — how far off to the side the walk starts, metres (default 3)`);
        if (w.face != null && w.face !== 'path' && !(typeof w.face === 'number' && isFinite(w.face))) out.push(`${where}: subject ${name} options.walk.face — degrees (0: the lens) or 'path' (keep the walking direction)`);
        if (w.at != null && typeof w.at !== 'string' && !(typeof w.at === 'number' && w.at >= 0)) out.push(`${where}: subject ${name} options.walk.at — when the walk starts: seconds into the scene or '@word'`);
      }
    }
    return out;
  }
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
    if (o.watch != null && o.watch !== false) out.push(`${where}: subject ${name} options.watch: false turns it off (stage 17: an animal in a shot with a speaking person watches the speaker — set by the shot)`);
    else if (o.watch === false && !['dog', 'cat', 'horse'].includes(name)) out.push(`${where}: subject ${name} options.watch: the animals watch a speaker (dog, cat, horse)`);
    for (const k of ['listen', 'glance', 'flinch']) if (o[k] != null && o[k] !== false) out.push(`${where}: subject ${name} options.${k}: false turns it off (stage 15: ${k === 'listen' ? 'a listener nods and mirrors the speaker — set by the shot' : k === 'glance' ? 'a speaker glances at a block as it lands' : 'a flinch when a title slams'}); the shot sets the rest`);
    for (const k of ['gestures', 'emotion']) if (o[k] != null && o[k] !== 'auto' && o[k] !== false) out.push(`${where}: subject ${name} options.${k}: 'auto' or false (stage 14: ${k === 'gestures' ? 'the hands act the say — on by default with act' : 'the face colours a word: cringe, strange, a warm line'})`);
    if ((o.gestures === 'auto' || o.emotion === 'auto') && (sc.say == null || sc.say === '')) out.push(`${where}: subject ${name} options.${o.gestures === 'auto' ? 'gestures' : 'emotion'}: they act the scene's say, and the scene has no \`say\``);
    if ((o.gestures === 'auto' || o.emotion === 'auto') && !isHuman) out.push(`${where}: subject ${name}: gestures and emotion are a person's — the cast's people are ${Object.keys(MEMBERS).join(', ')}`);
    if (!isHuman) {
      const p = Array.isArray(o.pose) ? o.pose[0] : o.pose;
      if (o.pose != null && !(typeof p === 'string' && (!Array.isArray(o.pose) || (o.pose.length === 2 && typeof o.pose[1] === 'number')))) out.push(`${where}: subject ${name} options.pose — idle, walk, look or a clip's name, or [clip, seconds]`);
      if (o.coat != null && typeof o.coat !== 'number' && !(COATS[name] && COATS[name][o.coat]) && !/^#[0-9a-f]{6}$/i.test(o.coat)) out.push(`${where}: subject ${name} options.coat "${o.coat}" — ${Object.keys(COATS[name] || {}).join(' ')}, #rrggbb (a tint), or a number (the fur's length ×)`);
      if (o.model != null && !(typeof o.model === 'string' && /^[a-z][a-z0-9_-]*$/.test(o.model))) out.push(`${where}: subject ${name} options.model — the name of an assets/animals/<name>.glb (tools/animal_import.py)`);
      if (o.body != null && o.body !== 'sculpt' && o.body !== 'model') out.push(`${where}: subject ${name} options.body "${o.body}" — 'model' (default: the licensed model when there is one) or 'sculpt'`);
    }
    if (isHuman) {
      if (o.tone != null && !TONES[o.tone] && !/^#[0-9a-f]{6}$/i.test(o.tone)) out.push(`${where}: subject ${name} options.tone "${o.tone}" — one of ${Object.keys(TONES).join(' ')} or #rrggbb`);
      const hs = typeof o.hair === 'object' && o.hair ? o.hair.style : o.hair;
      if (hs != null && !['short', 'long', 'bob', 'bun', 'curly', 'buzz', 'bald'].includes(hs)) out.push(`${where}: subject ${name} options.hair "${hs}" — short long bob bun curly buzz bald, or { style, color, length, curl }`);
      if (typeof o.outfit === 'string' && !OUTFITS[o.outfit]) out.push(`${where}: subject ${name} options.outfit "${o.outfit}" — ${Object.keys(OUTFITS).join(' ')}, or { ${OUTFIT_KEYS.join(', ')} }`);
      if (o.outfit && typeof o.outfit === 'object') {
        for (const k of Object.keys(o.outfit)) if (!OUTFIT_KEYS.includes(k)) out.push(`${where}: subject ${name} options.outfit.${k} — an outfit takes ${OUTFIT_KEYS.join(', ')}`);
        if (o.outfit.base != null && !OUTFITS[o.outfit.base]) out.push(`${where}: subject ${name} options.outfit.base "${o.outfit.base}" — ${Object.keys(OUTFITS).join(' ')}`);
        for (const k of ['pattern', 'bottomPattern']) if (o.outfit[k] != null && !PATTERNS.includes(o.outfit[k])) out.push(`${where}: subject ${name} options.outfit.${k} "${o.outfit[k]}" — ${PATTERNS.join(' ')}`);
        if (o.outfit.skirt != null && o.outfit.skirt !== false && !SKIRTS[o.outfit.skirt]) out.push(`${where}: subject ${name} options.outfit.skirt "${o.outfit.skirt}" — ${Object.keys(SKIRTS).join(' ')}`);
      }
      if (o.ethnicity != null && !(typeof o.ethnicity === 'string' ? ETHNIC.includes(o.ethnicity) : o.ethnicity && typeof o.ethnicity === 'object' && Object.keys(o.ethnicity).every(k => ETHNIC.includes(k)))) out.push(`${where}: subject ${name} options.ethnicity — ${ETHNIC.join(' ')}, or a mix { african, asian, caucasian }`);
      if (o.body != null && o.body !== 'sculpt' && o.body !== 'makehuman') out.push(`${where}: subject ${name} options.body "${o.body}" — 'makehuman' or 'sculpt'`);
      if (o.base != null && !['vitruvian', 'makehuman', 'sculpt', 'stylized'].includes(o.base)) out.push(`${where}: subject ${name} options.base "${o.base}" — 'vitruvian' (default for ${VIT_MEMBERS.join(', ')}), 'makehuman', 'sculpt' or 'stylized' (${STY_MEMBERS.join(', ')})`);
      if (o.base === 'stylized') {
        if (!STY_MEMBERS.includes(name)) out.push(`${where}: subject ${name} options.base 'stylized' — the stylized body is a ${STY_MEMBERS.join(' or a ')} (the pack has no child or elder)`);
        for (const k of ['lips', 'act', 'face', 'blink', 'gaze', 'emotion']) if (o[k] != null && o[k] !== false) out.push(`${where}: subject ${name} options.${k}: the stylized body has no face rig (no blendshapes) — use the Vitruvian body (no base) for a face that speaks or acts`);
        for (const k of ['eyes', 'build', 'muscle', 'ethnicity', 'detail', 'age']) if (o[k] != null) out.push(`${where}: subject ${name} options.${k}: not on the stylized body — it takes tone, hair, beard, outfit, curl and seed`);
        if (hs != null && !STY_HAIRS.includes(hs)) out.push(`${where}: subject ${name} options.hair "${hs}" on the stylized body — ${STY_HAIRS.join(' ')} (the pack's hair set)`);
        if (o.curl != null && !(typeof o.curl === 'number' && o.curl >= 0 && o.curl <= 2)) out.push(`${where}: subject ${name} options.curl — how far the fingers curl, 0 (flat, the pack's T-pose hands) … 1 (relaxed, the default) … 2 (a loose fist)`);
        if (o.beard != null && o.beard !== true && o.beard !== false && o.beard !== 'full') out.push(`${where}: subject ${name} options.beard on the stylized body — true (the pack's full beard) or false`);
      }
      if (o.complexion != null) {
        const c = o.complexion,
          keys = ['nose', 'cheeks', 'ears', 'undereye', 'beard', 'moles', 'asymmetry'];
        if (o.base === 'stylized') out.push(`${where}: subject ${name} options.complexion: not on the stylized body — the stylized cast stays stylized (use the Vitruvian body)`);
        else if (c !== false && !(c && typeof c === 'object' && !Array.isArray(c))) out.push(`${where}: subject ${name} options.complexion — false (the face as the asset has it) or { ${keys.join(', ')} }`);
        else if (c)
          for (const k of Object.keys(c)) {
            if (!keys.includes(k)) out.push(`${where}: subject ${name} options.complexion.${k} — a complexion takes ${keys.join(', ')}`);
            else if (k === 'moles' ? !(Number.isInteger(c[k]) && c[k] >= 0 && c[k] <= 6) : !(typeof c[k] === 'number' && c[k] >= 0 && c[k] <= 1)) out.push(`${where}: subject ${name} options.complexion.${k} — ${k === 'moles' ? 'a count 0…6' : 'a number 0…1'}`);
          }
      }
      if (o.likeness != null && o.likeness !== false) {
        const L = likeness();
        if (o.likeness !== true && !(typeof o.likeness === 'string' && /\.likeness\.json$/.test(o.likeness))) out.push(`${where}: subject ${name} options.likeness — true (the video's //@likeness) or its file's name, e.g. 'me.likeness.json'`);
        else if (!L) out.push(`${where}: subject ${name} options.likeness: the video carries no likeness — add  //@likeness <name>.likeness.json consent=yes  (\`reely likeness <photo> --consent …\` measures it from a photo of a person who agreed)`);
        else if (typeof o.likeness === 'string' && o.likeness !== L.file) out.push(`${where}: subject ${name} options.likeness '${o.likeness}': the video's likeness is ${L.file} (//@likeness) — one likeness per video`);
        if (o.base === 'stylized') out.push(`${where}: subject ${name} options.likeness: not on the stylized body — a likeness is measured for the realistic face (the Vitruvian body)`);
      }
      if (o.shape != null) {
        const v = o.shape;
        if (!(v && typeof v === 'object' && !Array.isArray(v))) out.push(`${where}: subject ${name} options.shape — { ${SHAPE_KEYS.join(', ')} }, each −1…1`);
        else
          for (const k of Object.keys(v))
            if (!SHAPE_KEYS.includes(k)) out.push(`${where}: subject ${name} options.shape.${k} — a shape takes ${SHAPE_KEYS.join(', ')} (each −1…1)`);
            else if (!(typeof v[k] === 'number' && v[k] >= -1 && v[k] <= 1)) out.push(`${where}: subject ${name} options.shape.${k} — a number −1…1 (${{ width: 'the face 7 % wider at the cheekbones a step', jaw: 'the jaw 10 % wider at its angles', nose: 'the nose 3.5 mm longer', length: 'the chin 6 mm lower' }[k]})`);
        if ((o.base != null && o.base !== 'vitruvian') || o.body != null) out.push(`${where}: subject ${name} options.shape: the Vitruvian body only (no base or body, or base: 'vitruvian')`);
      }
      if (o.muscle != null && !(typeof o.muscle === 'number' && o.muscle >= 0 && o.muscle <= 1)) out.push(`${where}: subject ${name} options.muscle — a number 0…1`);
      if (o.micro != null && typeof o.micro !== 'boolean') out.push(`${where}: subject ${name} options.micro — true (the default: the face's small life, the breath before a phrase, brow flashes) or false`);
      if (o.micro != null && o.base === 'stylized') out.push(`${where}: subject ${name} options.micro: not on the stylized body — it has no face rig`);
      if (o.translucent != null && typeof o.translucent !== 'boolean') out.push(`${where}: subject ${name} options.translucent — true (the default: thin flesh — ears, nostrils, lips — glows when backlit) or false`);
      if (o.translucent != null && o.base === 'stylized') out.push(`${where}: subject ${name} options.translucent: not on the stylized body — the stylized cast stays stylized`);
      if (o.hair && typeof o.hair === 'object')
        for (const k of ['flyaway', 'patchy', 'strandVar', 'shiftVar'])
          if (o.hair[k] != null && !(typeof o.hair[k] === 'number' && o.hair[k] >= 0 && o.hair[k] <= 1)) out.push(`${where}: subject ${name} options.hair.${k} — a number 0…1 (${{ flyaway: 'the share of strands that leave their clump', patchy: 'how far the roots thin in patches', strandVar: 'how far strands differ in shade', shiftVar: 'how far the highlight band breaks strand by strand' }[k]})`);
      if (o.gaze != null && o.base !== 'stylized') {
        const bad = gazeProblem(o.gaze);
        if (bad) out.push(`${where}: subject ${name} options.gaze ${bad}`);
      }
      if (o.detail != null && !(typeof o.detail === 'number' && o.detail >= 0 && o.detail <= 3)) out.push(`${where}: subject ${name} options.detail — the scan skin's depth, a number 0…3`);
      out.push(...bodyProblems(o, name, where));
      if (o.face && !Array.isArray(o.face)) for (const k of Object.keys(o.face)) if (!RIG.includes(k)) out.push(`${where}: subject ${name} options.face.${k} — the rig has ${RIG.join(' ')}`);
    }
    return out;
  }

  REAL.cast = { vitBuildGain, vitBellyGain, STY_MEMBERS, STY_HAIRS, STY_BONES, styHairPiece, styRegions, useStylized, VIT_RIG, VIT_MEMBERS, vitWeights, vitToneMix, vitFile, useVitruvian, mhSource: () => mhSource(), mhShape, mhBoneShare, MH_FILE, MH_UNITS, TONE_ETHNIC, mhAgeValue, mhLevels, mhAges, ethnicMix, mhMacro, macroWeights, mhUnitWeights, useMakeHuman, headSpan, craniumOf, BREED, BODY, garmentParts, CANON, MM, LID, TEETH, EYE, MOUTH, JAW, lidEdge, dentalArch, earParts, TONES, HAIR, EYES, OUTFITS, WARDROBE, PATTERNS, SKIRTS, garmentPattern, skirtRings, MEMBERS, COATS, RIG, MORPHS, EXPR, humanSpec, headParts, bodyParts, scalpMask, animalParts, animalClip, earTwitch, coatTint, animalChannels, animalModel, ANIMAL_ROLES, visemeWeights, consonantAt, blinkAt, saccadeAt, fixations, eyeDriver, gazeProblem, GAZES, complexionOf, complexionAt, SHAPE_KEYS, shapeOf, shapeMove, likeness, withLikeness, earAt, thicknessAt, idleAt, breathAt, weightAt, phrasesOf, GESTURE, GESTURE_POSE, gesturePlan, gestureAt, fingerScale, ARM, armDirs, armRig, EMOTION, emotionPlan, emotionAt, actingOf, LISTEN, listenPlan, listenAt, flinchAt, GLANCE, glancePlan, withGlances, conversationGaze, CLOTH, clothAt, CREASE, creaseAt, CLOTH_MORPHS, clothMorph, creaseVerts, vitCreaseJoints, sleeveRings, blinkPlan, slotBlinkAt, speechBlinks, inhaleAt, microAt, weightPlan, driftAt, HAND_CURL, HAND_CLOSE, handAxes, handPose, expressionAt, faceKeys, faceAt, morphAt, morphTargets, validate, STUB_HAIR, STUB_SKIN, WALK, walkPlan, walkAt, propGap, HOLD_GAP, walkDistance, limbIK, HOLD, HANDS, holdOf, freeHandPlan, SIT, seatOf, propMesh, LEAN, placeOf, walkSpecOf, standsOf, nearName, bodyProblems };
})(typeof window !== 'undefined' ? window.Reel : globalThis.Reel);
