/*!
 * styles/realistic.js — the realistic render mode (Three.js, embedded, no network)
 * ─────────────────────────────────────────────────────────────────────────────
 * A scene is a *shot*: subjects on a set, lit by a rig, seen through a lens.
 *
 *   shot: { subject: 'penguin', set: 'snow', light: 'dawn', particles: 'snow',
 *           camera: 'push-in', focus: [['@start', 'background'], ['@feathers', 'subject']] }
 *
 *   materials   physically based (GGX, clear coat, sheen) with procedural surface detail: bump, roughness and
 *               albedo variation from 3D noise, a wrap + back-scatter term for skin / snow / wax, snow glitter
 *   light       a shadow-casting key, a rim, sky fill, image-based reflections from the same procedural sky;
 *               soft shadows; light made visible in the air by ray-marching haze against the key's depth map
 *   lens        focal length and f-stop: depth of field from a real circle of confusion (bokeh that keeps
 *               highlights, foreground blur that covers what is behind it), focus that can follow a subject
 *               or rack on a word; bloom, halation, vignette, a touch of chromatic fringe
 *   time        every frame is the average of several moments inside the shutter (180°) — motion blur and
 *               anti-aliasing from the same samples; film grain that follows the exposure
 *   camera      slow moves: push-in, pull-out, drift, orbit, rise, descend, tilt-up, static, handheld
 *   colour      scene-referred HDR → ACES → a grade per light rig (white balance, split-tone, contrast)
 *
 * Everything is a pure function of scene time, so a frame is the same pixels on every run.
 * Titles, captions and blocks are drawn on top by the engine exactly as in the other styles.
 * Subjects, sets, light rigs, particles and camera moves live in Reel.real (styles/_models.js adds the
 * organic library: eye, brain, hand, face, animals). `reely real` prints the catalog.
 *
 * Quality tiers (?stage3d=…, record.py / sheet.py --stage3d):
 *   full     1080×1920, 4 shutter samples        the recording
 *   draft    60 % resolution, 2 samples          the live player and the QA sheet on a CPU
 *   preview  50 % resolution, 1 sample           `reely preview`
 */
(function (R) {
  'use strict';
  const { W, H, PI, TAU, clamp, lerp, ease, E, prog, rng, makeCanvas, grad, shapes, trace, spline, bbox, noise } = R;
  let T3 = null,
    G = null; // THREE namespace + GL state, created in init()

  // ── the registry: everything a shot can name ─────────────────────────────
  const REAL = (R.real = R.real || {});
  for (const k of ['subjects', 'sets', 'lights', 'particles', 'moves', 'looks']) REAL[k] = REAL[k] || {};
  REAL.subject = REAL.subject || ((name, def) => ((REAL.subjects[name] = Object.assign({ name }, def)), def));

  const PAL = { ink: '#ffffff', paper: '#0d0f14', white: '#ffffff', accent: '#ffc46b', amber: '#ffc46b', ice: '#8fd3ff', coral: '#ff7d6b', moss: '#8ad6a0', lilac: '#b9a4ff', rose: '#ff9ec4' };
  PAL.list = [PAL.amber, PAL.ice, PAL.coral, PAL.moss, PAL.lilac, PAL.rose];
  if (R.palette) {
    // //@palette colours the overlays (blocks, title accent); the world keeps physical colours
    Object.assign(PAL, { accent: R.palette.accent });
    PAL.list = R.palette.colors.slice();
  }

  // ── light rigs ───────────────────────────────────────────────────────────
  // sun: [azimuth°, elevation°] — azimuth 0 is behind the camera, 90 from the right, 180 straight into the lens.
  // prettier-ignore
  Object.assign(REAL.lights, {
    day:      { about: 'clear midday sun, blue sky',                 sun: [50, 52],   key: '#fff1dc', keyI: 3.6, zen: '#2f6fd0', hor: '#b9d6f2', gnd: '#8c8f96', amb: 1.0,  rim: 0.5, haze: 0.25, exp: 0.9,  bloom: 0.5,  wb: [1, 1, 1],          shadow: '#0a1830', high: '#fff6e8', contrast: 1.06, sat: 1.05 },
    dawn:     { about: 'low pink-gold sun, long shadows, cold air',  sun: [138, 9],   key: '#ffc79c', keyI: 3.8, zen: '#3b5a9a', hor: '#f4c9b6', gnd: '#7b879c', amb: 0.85, rim: 1.0, haze: 0.7,  exp: 1.0,  bloom: 0.8,  wb: [1.02, 1, 1.04],    shadow: '#0b2238', high: '#ffe2c4', contrast: 1.08, sat: 1.06 },
    golden:   { about: 'golden hour: warm backlight and haze',       sun: [150, 14],  key: '#ffa64d', keyI: 4.6, zen: '#5a7fc0', hor: '#ffd9a0', gnd: '#9a8468', amb: 0.8,  rim: 1.2, haze: 0.85, exp: 1.0,  bloom: 0.9,  wb: [1.05, 1, 0.94],    shadow: '#13233a', high: '#ffe7b8', contrast: 1.1,  sat: 1.1 },
    overcast: { about: 'soft cool daylight, almost no shadows',      sun: [40, 60],   key: '#e6eef8', keyI: 1.6, zen: '#8fa3b8', hor: '#d5dee8', gnd: '#8b939c', amb: 1.5,  rim: 0.3, haze: 0.5,  exp: 0.95, bloom: 0.4,  wb: [0.97, 1, 1.05],    shadow: '#0e1c2a', high: '#eef4ff', contrast: 1.02, sat: 0.92 },
    night:    { about: 'moonlight: blue key, deep shadows, stars',   sun: [125, 34],  key: '#9db8ff', keyI: 2.0, zen: '#03050f', hor: '#16224a', gnd: '#0a0d18', amb: 0.45, rim: 0.9, haze: 0.45, exp: 1.1,  bloom: 0.9,  wb: [0.92, 1, 1.12],    shadow: '#040a1c', high: '#cfdcff', contrast: 1.12, sat: 0.9,  stars: 1 },
    studio:   { about: 'dark studio: a large soft key and a rim',    sun: [42, 44],   key: '#fff4e6', keyI: 3.2, zen: '#0e1014', hor: '#1c1f27', gnd: '#101216', amb: 0.55, rim: 1.3, haze: 0.2,  exp: 1.0,  bloom: 0.6,  wb: [1, 1, 1],          shadow: '#070b14', high: '#fff3e4', contrast: 1.08, sat: 1.0,  softbox: 1 },
    dramatic: { about: 'one hard side light out of darkness',        sun: [100, 30],  key: '#ffd9b0', keyI: 5.0, zen: '#020203', hor: '#0b0c10', gnd: '#050506', amb: 0.16, rim: 1.6, haze: 0.6,  exp: 1.0,  bloom: 1.0,  wb: [1.03, 1, 0.96],    shadow: '#03060c', high: '#ffe6c8', contrast: 1.16, sat: 0.96, softbox: 1 },
    lab:      { about: 'clean cool light for science close-ups',     sun: [35, 55],   key: '#eaf6ff', keyI: 3.0, zen: '#10202c', hor: '#27414f', gnd: '#152028', amb: 0.9,  rim: 1.1, haze: 0.3,  exp: 1.0,  bloom: 0.7,  wb: [0.96, 1, 1.06],    shadow: '#04121c', high: '#e6faff', contrast: 1.06, sat: 0.98, softbox: 1 },
  });
  // prettier-ignore
  Object.assign(REAL.lights, {
    aurora:   { about: 'polar night under a green aurora, stars',     sun: [128, 30],  key: '#8fb2ff', keyI: 1.7, zen: '#01040c', hor: '#0b2b36', gnd: '#061219', amb: 0.6,  rim: 1.0, haze: 0.4,  exp: 1.2,  bloom: 1.2,  wb: [0.9, 1, 1.06],     shadow: '#02242c', high: '#d8f4ff', contrast: 1.12, sat: 1.05, stars: 1, aurora: 1, cloud: 0 },
    storm:    { about: 'a blizzard at dusk: flat cold light, deep blue', sun: [118, 26], key: '#aebfd8', keyI: 1.7, zen: '#17232f', hor: '#3c4c5e', gnd: '#1a2530', amb: 1.25, rim: 1.0, haze: 1.0,  exp: 1.05, bloom: 1.0,  wb: [0.93, 1, 1.07],    shadow: '#06222e', high: '#dfeaf6', contrast: 1.1,  sat: 0.72, cloud: 0 },
    // the end of a sunset (stage 17: golden → twilight → night inside one scene): the sun under the horizon, its glow low
    twilight: { about: 'after sunset: a rose and violet sky, the light low, soft and cooling', sun: [160, 3], key: '#f0a6a0', keyI: 1.15, zen: '#28306a', hor: '#e49a8c', gnd: '#33344a', amb: 0.75, rim: 0.9, haze: 0.6, exp: 1.12, bloom: 0.95, wb: [0.99, 1, 1.04], shadow: '#121a3a', high: '#ffd8cc', contrast: 1.06, sat: 1.0 },
  });
  // Portrait rigs (stage 1 of PROGRAM.md): a soft key at three quarters, a weak fill from the camera's other side
  // (`fill`: its share of the key — the key : fill ratio lands near 1 / fill on the face), a rim behind. `catch` is the
  // source's shape in the cornea ('box' a softbox, 'window' its panes) and its size [w, h] in eye radii.
  // prettier-ignore
  Object.assign(REAL.lights, {
    loop:      { about: 'loop portrait light: a soft key at three quarters, a weak fill, a rim behind', sun: [40, 32],  key: '#fff1e2', keyI: 3.2, zen: '#121418', hor: '#23262e', gnd: '#121418', amb: 0.3,  rim: 1.2, haze: 0.15, exp: 1.0,  bloom: 0.55, wb: [1.01, 1, 0.99], shadow: '#080b12', high: '#fff2e2', contrast: 1.06, sat: 1.0,  softbox: 1, fill: 0.05, catch: { shape: 'box', size: [0.1, 0.125] } },
    rembrandt: { about: 'Rembrandt: the key high at the side, a triangle of light on the far cheek, little fill', sun: [58, 42],  key: '#ffe9d2', keyI: 3.6, zen: '#0b0c0f', hor: '#17191f', gnd: '#0c0d10', amb: 0.28, rim: 1.0, haze: 0.2,  exp: 1.02, bloom: 0.6,  wb: [1.03, 1, 0.97], shadow: '#06080e', high: '#ffeedd', contrast: 1.1,  sat: 0.98, softbox: 1, fill: 0.05, catch: { shape: 'box', size: [0.08, 0.1] } },
    window:    { about: 'window light: a tall soft source at the side, daylight-cool, the room dim behind', sun: [72, 14],  key: '#f2f5ff', keyI: 3.0, zen: '#1a1d22', hor: '#2c3036', gnd: '#16181b', amb: 0.45, rim: 0.5, haze: 0.25, exp: 1.02, bloom: 0.5,  wb: [0.99, 1, 1.02], shadow: '#0a0e14', high: '#f4f7ff', contrast: 1.05, sat: 0.98, softbox: 1, fill: 0.22, catch: { shape: 'window', size: [0.09, 0.13] } },
  });
  // A person lit by a studio rig that names no fill gets this one (a portrait wants ≈ 3 : 1 on the face, not the
  // 7 : 1 a bare key leaves); scenes without people never see it.
  const PERSON_FILL = { studio: 0.24, dramatic: 0.1, lab: 0.22 };
  // ── post (stage 9) ───────────────────────────────────────────────────────
  // How far a skin pixel keeps the light rig's own grade under a look (0: the look everywhere; 1: skin untouched by it).
  const PROTECT = 0.65;
  /** The film's push: 0 for a well-lit frame; more as the exposure is pushed (1.5 a stop) and as the key falls
   *  under a studio's (a night, an overcast day): the grain grows with it. 0…2. */
  const isoOf = (exposure, L) => clamp(Math.log2(Math.max(1e-3, exposure)) * 1.5 + clamp((2.6 - (L.keyI || 3)) / 1.2), 0, 2);
  REAL.post = { PROTECT, isoOf };
  const MOOD_LIGHT = { day: 'day', warm: 'golden', cool: 'overcast', night: 'night', soft: 'studio', vivid: 'dramatic' };

  // ── looks: a grade on top of the rig's own ───────────────────────────────
  // prettier-ignore
  Object.assign(REAL.looks, {
    natural:       { about: 'the light rig as it is' },
    'teal-orange': { about: 'cold shadows, warm highlights',        shadow: '#00303a', high: '#ffd9a8', sat: 1.1, contrast: 1.1 },
    bleach:        { about: 'low saturation, hard contrast',        sat: 0.6, contrast: 1.22 },
    warm:          { about: 'amber cast, soft contrast',            wb: [1.08, 1, 0.9], contrast: 0.98 },
    cold:          { about: 'blue cast',                            wb: [0.9, 1, 1.12] },
    mono:          { about: 'black and white',                      sat: 0, contrast: 1.15, protect: 0, shadow: '#000000', high: '#ffffff' }, // black and white on purpose: the skin goes grey with the rest
  });

  // ── shaders ──────────────────────────────────────────────────────────────
  const NOISE = `
    float h13(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
    float h12(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
    float vn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(mix(h13(i), h13(i + vec3(1,0,0)), f.x), mix(h13(i + vec3(0,1,0)), h13(i + vec3(1,1,0)), f.x), f.y),
                 mix(mix(h13(i + vec3(0,0,1)), h13(i + vec3(1,0,1)), f.x), mix(h13(i + vec3(0,1,1)), h13(i + vec3(1,1,1)), f.x), f.y), f.z); }
    float fbm(vec3 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 3; i++){ s += a * vn(p); p = p * 2.03 + 17.1; a *= 0.5; } return s / 0.875; }`;
  // Surface detail comes from one fetch of a small tiling 3D texture: .r is three octaves of noise, .g two finer ones.
  // (Computing the same from hashes, or from one fetch per octave, more than doubles the cost of every lit pixel.)
  const NOISE_TEX = `uniform highp sampler3D tNoise;
    float h13(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }`;
  const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
  const FRAG = {
    sky: `uniform vec3 uZen, uHor, uGnd, uSunDir, uSunCol; uniform float uDisc, uStars, uCloud, uAurora, uTime; varying vec3 vDir; ${NOISE}
      void main(){ vec3 d = normalize(vDir); float h = d.y;
        vec3 c = mix(uHor, uZen, pow(smoothstep(0.0, 1.0, max(h, 0.0)), 0.5));
        c = mix(c, uGnd, smoothstep(0.0, -0.22, h));
        float s = max(dot(d, uSunDir), 0.0);
        c += uSunCol * (pow(s, 5.0) * 0.1 + pow(s, 48.0) * 0.45);
        if (uCloud > 0.0 && h > 0.0) { float cl = fbm(vec3(d.xz / (h + 0.22) * 1.2, 3.0)); c = mix(c, mix(uHor, vec3(1.0), 0.45) + uSunCol * 0.25 * pow(s, 3.0), smoothstep(0.52, 0.82, cl) * uCloud * smoothstep(0.0, 0.2, h)); }
        if (uAurora > 0.0 && h > 0.04) { // curtains: a wandering band seen from below, striped by rays, green at the foot and violet above
          vec2 q = d.xz / (h + 0.18); float bend = vn(vec3(q.x * 0.7 + uTime * 0.02, q.y * 0.35, 2.0)) - 0.5;
          float band = exp(-pow((q.y * 0.45 + bend * 1.6 + 0.9) * 2.2, 2.0)) + 0.55 * exp(-pow((q.y * 0.45 - bend * 1.3 + 2.0) * 2.6, 2.0));
          float rays = 0.45 + 0.55 * vn(vec3(q.x * 7.0 + bend * 3.0, uTime * 0.12, 5.0));
          c += uAurora * mix(vec3(0.08, 0.95, 0.5), vec3(0.3, 0.25, 0.9), smoothstep(0.25, 0.8, h)) * band * rays * smoothstep(0.04, 0.2, h) * 0.9; }
        c += uSunCol * smoothstep(0.99955, 0.9997, s) * 30.0 * uDisc;
        if (uStars > 0.0) { vec3 sc = d * 190.0, id = floor(sc); float tw = h13(id); c += uStars * step(0.9965, tw) * smoothstep(0.32, 0.05, length(fract(sc) - 0.5)) * smoothstep(0.02, 0.3, h) * (0.5 + 2.5 * h13(id + 3.0)); }
        gl_FragColor = vec4(c, 1.0); }`,
    // Add one shutter sample into the accumulation target. A NaN (a shader's 0 / 0) is carried on as a large negative
    // value — min(NaN, 64) would return 64 and hide it as a sparkle — for the final pass to mark (NAN_MARK).
    acc: 'uniform sampler2D tColor; uniform float uW; varying vec2 vUv; void main(){ vec3 s = texture2D(tColor, vUv).rgb; gl_FragColor = vec4((s == s ? min(s, vec3(64.0)) : vec3(-1e4)) * uW, uW); }',
    // Light in the air: march the view ray through height fog, test every step against the key light's depth map.
    vol: `uniform sampler2D tDepth, tLight; uniform mat4 uInvVP, uLightVP; uniform vec3 uCam, uSunDir, uSunCol, uAmb, uGlowPos, uGlowCol; uniform float uDensity, uFalloff, uG, uMaxDist, uSeed; varying vec2 vUv; ${NOISE}
      void main(){ float z = texture2D(tDepth, vUv).x; vec4 wp = uInvVP * vec4(vUv * 2.0 - 1.0, z * 2.0 - 1.0, 1.0); wp /= wp.w;
        vec3 rd = wp.xyz - uCam; float dist = min(length(rd), uMaxDist); rd = normalize(rd);
        float dt = dist / float(VSTEPS), j = h12(gl_FragCoord.xy + uSeed);
        float cosT = dot(rd, uSunDir), g = uG, phase = (1.0 - g * g) / (12.566 * pow(1.0 + g * g - 2.0 * g * cosT, 1.5));
        vec3 acc = vec3(0.0); float tr = 1.0;
        for (int i = 0; i < VSTEPS; i++){ vec3 p = uCam + rd * (float(i) + j) * dt; float dens = uDensity * exp(-max(p.y, 0.0) * uFalloff);
          vec4 lp = uLightVP * vec4(p, 1.0); vec3 l = lp.xyz * 0.5 + 0.5; float lit = 1.0;
          if (l.x > 0.0 && l.x < 1.0 && l.y > 0.0 && l.y < 1.0 && l.z < 1.0) lit = step(l.z - 0.003, texture2D(tLight, l.xy).x);
          vec3 gp = p - uGlowPos; // a point light scatters in the haze around it: the halo
          float e = exp(-dens * dt); acc += tr * (uSunCol * lit * phase + uAmb + uGlowCol / (dot(gp, gp) + 0.03)) * (1.0 - e); tr *= e; }
        gl_FragColor = vec4(acc, tr); }`,
    blur4: `uniform sampler2D tColor; uniform vec2 uDir; varying vec2 vUv;
      void main(){ vec4 c = texture2D(tColor, vUv) * 0.2270270270;
        c += (texture2D(tColor, vUv + uDir * 1.3846153846) + texture2D(tColor, vUv - uDir * 1.3846153846)) * 0.3162162162;
        c += (texture2D(tColor, vUv + uDir * 3.2307692308) + texture2D(tColor, vUv - uDir * 3.2307692308)) * 0.0702702703;
        gl_FragColor = c; }`,
    // Depth of field 1/2: half-resolution colour with the signed circle of confusion in alpha (−1 near … +1 far).
    pre: `uniform sampler2D tColor, tDepth; uniform vec2 uTexel; uniform float uNear, uFar, uFocus, uK, uMaxCoc; varying vec2 vUv;
      float viewZ(float d){ float z = d * 2.0 - 1.0; return (2.0 * uNear * uFar) / (uFar + uNear - z * (uFar - uNear)); }
      void main(){ vec3 c = (texture2D(tColor, vUv + uTexel * vec2(-0.5, -0.5)).rgb + texture2D(tColor, vUv + uTexel * vec2(0.5, -0.5)).rgb + texture2D(tColor, vUv + uTexel * vec2(-0.5, 0.5)).rgb + texture2D(tColor, vUv + uTexel * vec2(0.5, 0.5)).rgb) * 0.25;
        float d = viewZ(texture2D(tDepth, vUv).x); gl_FragColor = vec4(min(c, vec3(32.0)), clamp(uK * (d - uFocus) / d, -uMaxCoc, uMaxCoc) / uMaxCoc); }`,
    // Depth of field 2/2: gather on a golden-angle disc. A sample counts when its own blur disc reaches this pixel;
    // a blurry background never bleeds over something sharper in front of it; bright samples weigh more (bokeh).
    dof: `uniform sampler2D tPre; uniform vec2 uTexel; uniform float uMaxCoc, uBokeh; varying vec2 vUv;
      void main(){ vec4 c0 = texture2D(tPre, vUv); float r0 = abs(c0.a) * uMaxCoc; vec3 acc = c0.rgb; float ws = 1.0, near = max(-c0.a, 0.0);
        for (int i = 1; i <= DTAPS; i++){ float fi = float(i), rr = sqrt(fi / float(DTAPS)) * uMaxCoc; vec2 o = vec2(cos(fi * 2.39996), sin(fi * 2.39996)) * rr * uTexel;
          vec4 s = texture2D(tPre, vUv + o); float rs = abs(s.a) * uMaxCoc, w = smoothstep(rr - 1.0, rr + 1.0, rs);
          if (s.a > c0.a + 0.04) w *= smoothstep(rr - 1.0, rr + 1.0, r0);
          near = max(near, -s.a * w); w *= 1.0 + dot(s.rgb, vec3(0.33)) * uBokeh; acc += s.rgb * w; ws += w; }
        gl_FragColor = vec4(acc / ws, max(abs(c0.a), near)); }`,
    bright: `uniform sampler2D tColor; uniform vec2 uTexel; uniform float uThreshold; varying vec2 vUv;
      void main(){ vec3 c = (texture2D(tColor, vUv + uTexel * vec2(-1.0, -1.0)).rgb + texture2D(tColor, vUv + uTexel * vec2(1.0, -1.0)).rgb + texture2D(tColor, vUv + uTexel * vec2(-1.0, 1.0)).rgb + texture2D(tColor, vUv + uTexel * vec2(1.0, 1.0)).rgb) * 0.25;
        c = min(c, vec3(48.0)); float l = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(c * smoothstep(uThreshold, uThreshold + 0.8, l), 1.0); }`,
    // The lens and the film: fringe, depth of field, haze, bloom, halation, vignette → ACES → grade → sRGB → grain → gamut.
    // Stage 9 (post): the halation is a red halo AROUND a highlight (the light that crossed the film's base and came back),
    // never a tint over the highlight itself; the grade is done twice — the look's and the light rig's own — and a skin
    // pixel takes the rig's back by uProtect, so a strong look never turns a face green or grey (a mono look sets 0);
    // the gamut is compressed toward the pixel's own luminance before the clamp, so a pushed colour keeps its hue
    // instead of clipping a channel; the grain grows with the exposure's push (uIso) and lives in the lower mids,
    // with a little colour in it.
    final: `uniform sampler2D tColor, tDof, tVol, tB1, tB2, tB3; uniform float uBloom, uHalation, uVignette, uGrain, uIso, uSeed, uFringe, uExposure, uContrast, uSat, uContrast0, uSat0, uProtect, uAspect;
      uniform vec3 uWB, uShadow, uHigh, uWB0, uShadow0, uHigh0; varying vec2 vUv; ${NOISE}
      vec3 aces(vec3 v){ const mat3 m1 = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
        const mat3 m2 = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
        v = m1 * v; vec3 a = v * (v + 0.0245786) - 0.000090537, b = v * (0.983729 * v + 0.4329510) + 0.238081; return clamp(m2 * (a / b), 0.0, 1.0); }
      vec3 lens(vec2 uv){ vec4 d = texture2D(tDof, uv); return mix(texture2D(tColor, uv).rgb, d.rgb, smoothstep(0.035, 0.2, d.a)); }
      vec3 srgb(vec3 c){ return mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
      vec3 grade(vec3 c, vec3 wb, float sat, vec3 sh, vec3 hi, float con){ c = aces(c * wb * uExposure / 0.6);
        float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
        c = mix(vec3(l), c, sat); c += sh * (1.0 - l) * (1.0 - l) * 0.22; c *= mix(vec3(1.0), hi, smoothstep(0.25, 0.95, l));
        return (srgb(c) - 0.5) * con + 0.5; }
      // skin: the YCbCr box of human skin (every tone), soft-edged, on the rig's own picture — a person reads as skin
      // whatever the look does to them
      float skin(vec3 c){ float y = dot(c, vec3(0.299, 0.587, 0.114)), cb = (c.b - y) * 0.564, cr = (c.r - y) * 0.713;
        return smoothstep(0.08, 0.14, y) * smoothstep(0.97, 0.9, y) * smoothstep(-0.2, -0.17, cb) * smoothstep(0.01, -0.02, cb) * smoothstep(0.015, 0.035, cr) * smoothstep(0.2, 0.16, cr); }
      // gamut: pull an out-of-range colour toward its own luminance just far enough to fit, so the hue survives the clamp
      // (into a margin of 2/255: an edge colour stays a colour, never a channel at 0 or 255)
      vec3 gamut(vec3 c){ float lo = min(c.r, min(c.g, c.b)), hi = max(c.r, max(c.g, c.b)), e = 0.008 * smoothstep(0.03, 0.12, hi - lo), // a grey keeps its true black and white
          l = clamp(dot(c, vec3(0.2126, 0.7152, 0.0722)), e, 1.0 - e), k = 1.0;
        if (lo < e) k = min(k, (l - e) / max(l - lo, 1e-5)); if (hi > 1.0 - e) k = min(k, (1.0 - e - l) / max(hi - l, 1e-5));
        return vec3(l) + (c - vec3(l)) * clamp(k, 0.0, 1.0); }
      void main(){ vec3 raw = texture2D(tColor, vUv).rgb; vec4 air = texture2D(tVol, vUv);
        // stage 11: a pixel whose light is not a number is painted the NaN mark, exact magenta — a colour the gamut below
        // never lets through (it keeps every colour 2/255 off the rails) — for record.py's frame guard to count
        if (!(raw == raw) || min(raw.r, min(raw.g, raw.b)) < -100.0 || !(air == air)) { gl_FragColor = vec4(1.0, 0.0, 1.0, 1.0); return; }
        vec2 cc = vUv - 0.5; float r2 = dot(cc * vec2(uAspect, 1.0), cc * vec2(uAspect, 1.0)); vec2 f = cc * r2 * uFringe;
        vec3 col = vec3(lens(vUv + f).r, lens(vUv).g, lens(vUv - f).b);
        vec4 vol = texture2D(tVol, vUv); col = col * vol.a + vol.rgb;
        vec3 b3 = texture2D(tB3, vUv).rgb; col += (texture2D(tB1, vUv).rgb * 0.5 + texture2D(tB2, vUv).rgb * 0.38 + b3 * 0.32) * uBloom;
        float own = dot(col, vec3(0.2126, 0.7152, 0.0722)), halo = max(dot(b3, vec3(0.33)) - 0.35 * dot(texture2D(tB1, vUv).rgb, vec3(0.33)), 0.0);
        col += vec3(1.0, 0.22, 0.06) * halo * uHalation * (1.0 - smoothstep(0.35, 1.6, own));
        col *= 1.0 - uVignette * smoothstep(0.04, 0.42, r2);
        vec3 rig = grade(col, uWB0, uSat0, uShadow0, uHigh0, uContrast0);
        col = grade(col, uWB, uSat, uShadow, uHigh, uContrast);
        col = mix(col, rig, uProtect * skin(clamp(rig, 0.0, 1.0)));
        float gl = clamp(dot(col, vec3(0.3333)), 0.0, 1.0), g = (vn(vec3(gl_FragCoord.xy / 1.4, uSeed)) - 0.5) * 0.7 + (h12(gl_FragCoord.xy + uSeed * 7.31) - 0.5) * 1.1;
        vec3 gc = vec3(h12(gl_FragCoord.xy + uSeed * 3.17), h12(gl_FragCoord.xy + uSeed * 5.29 + 17.0), h12(gl_FragCoord.xy + uSeed * 9.71 + 41.0)) - 0.5;
        float amt = uGrain * (1.0 + 0.55 * uIso) * (0.3 + 0.95 * exp(-(gl - 0.32) * (gl - 0.32) / 0.07));
        float chroma = min(uSat, 1.0); // a black-and-white picture has black-and-white grain
        col += (g * mix(vec3(1.0), vec3(1.0, 0.96, 1.05), chroma) + gc * 0.35 * (0.5 + 0.5 * uIso) * chroma) * amt;
        gl_FragColor = vec4(clamp(gamut(col), 0.0, 1.0), 1.0); }`,
    // GPU particles: the position is a pure function of the per-particle seed and uTime. Out of focus they grow into
    // bokeh discs (same circle of confusion as the lens); `uShadowed` hides the ones the key light does not reach.
    pv: `attribute vec4 aSeed; uniform float uTime, uPx, uFocus, uCocK, uMaxCoc, uSway, uTwinkle, uSizeMin, uSizeMax, uShadowed, uAlpha; uniform vec3 uBox, uOrigin, uVel; uniform sampler2D tLight; uniform mat4 uLightVP;
      varying float vA; varying float vSoft;
      void main(){ vec3 p = position * uBox + uVel * uTime * (0.6 + aSeed.w * 0.8);
        p.x += sin(uTime * (0.3 + aSeed.x) + aSeed.y * 6.2832) * uSway; p.z += cos(uTime * (0.25 + aSeed.z * 0.8) + aSeed.x * 6.2832) * uSway;
        p.y += sin(uTime * (0.2 + aSeed.y * 0.4) + aSeed.z * 6.2832) * uSway * 0.5;
        vec3 q = mod(p, uBox); p = q - uBox * 0.5 + uOrigin;
        vec4 mv = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv; float d = max(-mv.z, 0.01);
        float size = mix(uSizeMin, uSizeMax, aSeed.x * aSeed.x) * uPx / d, coc = min(abs(uCocK * (d - uFocus) / d), uMaxCoc) * 2.0, s2 = max(size + coc, 1.0);
        gl_PointSize = s2; vSoft = clamp(coc / max(size, 0.5) - 0.5, 0.0, 1.0);
        vA = uAlpha * min(1.0, (size * size + 1.0) / (s2 * s2) * 1.6) * smoothstep(0.25, 0.9, d) * smoothstep(0.0, 0.08, q.y / uBox.y) * smoothstep(1.0, 0.92, q.y / uBox.y);
        vA *= mix(1.0, 0.25 + 0.75 * abs(sin(uTime * (0.8 + aSeed.y * 2.4) + aSeed.z * 6.2832)), uTwinkle);
        if (uShadowed > 0.0) { vec4 lp = uLightVP * vec4(p, 1.0); vec3 l = lp.xyz * 0.5 + 0.5; float lit = 1.0;
          if (l.x > 0.0 && l.x < 1.0 && l.y > 0.0 && l.y < 1.0 && l.z < 1.0) lit = step(l.z - 0.003, texture2D(tLight, l.xy).x);
          vA *= mix(1.0, 0.06 + 0.94 * lit, uShadowed); } }`,
    // Breath vapour (stage 17): soft puffs at world positions the CPU writes each pose (styles/_world.js puffs), each as
    // large as it has grown and as faint as it has thinned; out of focus they open with the lens like the particles.
    vv: `attribute float aSize; attribute float aAlpha; uniform float uPx, uFocus, uCocK, uMaxCoc; varying float vA;
      void main(){ vec4 mv = viewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; float d = max(-mv.z, 0.01);
        float size = aSize * uPx / d, coc = min(abs(uCocK * (d - uFocus) / d), uMaxCoc) * 2.0, s2 = clamp(size + coc, 1.0, 512.0);
        gl_PointSize = s2; vA = aAlpha * min(1.0, (size * size + 1.0) / (s2 * s2) * 1.3) * smoothstep(0.12, 0.45, d); }`,
    vf: `uniform vec3 uColor; varying float vA;
      void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; float a = exp(-d * d * 3.2) * (1.0 - smoothstep(0.75, 1.0, d)); gl_FragColor = vec4(uColor, a * vA); }`,
    // Streaked snow (a blizzard): each flake is a short line from where it was a moment ago to where it is.
    lv: `attribute vec4 aSeed; attribute float aEnd; uniform float uTime, uStreak, uSway, uAlpha; uniform vec3 uBox, uOrigin, uVel; varying float vA;
      void main(){ float tt = uTime - aEnd * uStreak; vec3 p = position * uBox + uVel * tt * (0.6 + aSeed.w * 0.8);
        p.x += sin(tt * (0.3 + aSeed.x) + aSeed.y * 6.2832) * uSway; p.y += sin(tt * (0.7 + aSeed.y) + aSeed.z * 6.2832) * uSway * 0.6;
        vec3 q = mod(p, uBox); p = q - uBox * 0.5 + uOrigin; vec4 mv = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
        vA = uAlpha * (1.0 - aEnd * 0.85) * (0.35 + 0.65 * aSeed.x) * smoothstep(0.3, 1.2, -mv.z) * smoothstep(0.0, 0.06, q.y / uBox.y) * smoothstep(1.0, 0.94, q.y / uBox.y) * smoothstep(0.0, 0.03, q.x / uBox.x) * smoothstep(1.0, 0.97, q.x / uBox.x); }`,
    lf: 'uniform vec3 uColor; varying float vA; void main(){ gl_FragColor = vec4(uColor, vA); }',
    // Fur and down: the mesh drawn again and again, each copy a little further out along the normal. A copy keeps
    // only the pixels where a strand is still alive at that height, so the stack reads as soft fibres with a fuzzy
    // outline. Lit simply: wrapped key, sky / ground fill, a point light, shade at the roots, light through the tips.
    fv: `attribute float aShell; attribute float aFur; uniform float uLen, uDroop, uWind, uTime, uShells; varying vec3 vP, vN, vNw, vV, vC; varying float vH, vF;
      void main(){ vH = (uShells - aShell) / uShells; vF = aFur; /* aShell is the shell's index: fewer shells drawn are spread evenly */ vec3 n = normalize(normal), p = position + n * uLen * aFur * vH;
        p.y -= uDroop * uLen * aFur * vH * vH;
        p.x += sin(uTime * 2.6 + position.y * 9.0 + position.z * 7.0) * uWind * uLen * aFur * vH * vH;
        vP = position; vN = normalize(normalMatrix * n); vNw = normalize(mat3(modelMatrix) * n); vC = color;
        vec4 mv = modelViewMatrix * vec4(p, 1.0); vV = -mv.xyz; gl_Position = projectionMatrix * mv; }`,
    ff: `uniform highp sampler3D tNoise; uniform float uFreq, uLean, uThin, uGloss, uFogDen; uniform vec3 uKeyDir, uKeyCol, uAmbSky, uAmbGnd, uPointPos, uPointCol, uFogCol, uTip;
      varying vec3 vP, vN, vNw, vV, vC; varying float vH, vF;
      void main(){ vec3 q = vP * uFreq; q.y += vH * uLean;
        if (vF < 0.02) discard;
        vec2 nz = texture(tNoise, q).rg; float strand = nz.y * 0.8 + nz.x * 0.2; // one fetch: every extra one is paid for on every shell
        strand = mix(strand, 0.5, smoothstep(0.012, 0.03, length(fwidth(vP * uFreq)))); // too far to resolve strands: a shorter, solid coat instead of sparkle
        if (strand < mix(0.36, uThin, vH)) discard;
        vec3 N = normalize(vN), V = normalize(vV); float ndl = dot(N, uKeyDir), occ = mix(0.3, 1.0, vH * vH * 0.6 + vH * 0.4);
        vec3 base = vC * mix(vec3(1.0), uTip, vH * vH) * (0.85 + 0.3 * nz.x);
        vec3 col = base * (uKeyCol * clamp((ndl + 0.55) / 1.55, 0.0, 1.0) * 0.42 + mix(uAmbGnd, uAmbSky, vNw.y * 0.5 + 0.5) * 1.5) * occ;
        float rim = pow(1.0 - abs(dot(N, V)), 2.2);
        col += mix(base, vec3(1.0), 0.35) * uKeyCol * rim * (0.05 + 0.5 * pow(max(dot(-V, uKeyDir), 0.0), 2.0) + 0.12 * max(ndl, 0.0)) * vH * uGloss;
        vec3 L = uPointPos + vV; float d2 = dot(L, L); L = normalize(L);   // the practical light: wraps far around and glows through the tips
        col += base * uPointCol * (clamp(dot(N, L) * 0.6 + 0.4, 0.0, 1.0) * occ + rim * 0.6 * vH) / (d2 + 0.05) * 0.08;
        float fd = length(vV); col = mix(uFogCol, col, exp(-uFogDen * uFogDen * fd * fd));
        gl_FragColor = vec4(col, 1.0); }`,
    pf: `uniform vec3 uColor; varying float vA; varying float vSoft;
      void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; float soft = smoothstep(1.0, 0.0, d); float a = mix(soft * soft, smoothstep(1.0, 0.82, d), vSoft);
        gl_FragColor = vec4(uColor, a * vA); }`,
  };

  // ── materials ────────────────────────────────────────────────────────────
  // One MeshPhysicalMaterial, extended once: 3D-noise bump / roughness / albedo variation in object space (so it
  // sticks to a turning subject), a wrap + back-scatter term for the key light, and glitter.
  // prettier-ignore
  const MATS = {
    matte:   { roughness: 0.85 },
    plastic: { roughness: 0.35, clearcoat: 0.4, clearcoatRoughness: 0.2 },
    metal:   { roughness: 0.28, metalness: 1, bump: 0.004, scale: 40, roughVar: 0.25 },
    rock:    { color: '#77736c', roughness: 0.92, bump: 0.06, scale: 3.2, vary: 0.5, roughVar: 0.3 },
    snow:    { color: '#f4f8ff', roughness: 0.82, bump: 0.02, scale: 5, vary: 0.08, sss: 0.55, sssCol: '#9fd0ff', sparkle: 1 },
    ice:     { color: '#cfe9f7', roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.08, bump: 0.01, scale: 2.2, vary: 0.25, roughVar: 0.3, sss: 0.7, sssCol: '#6fd0ff', ior: 1.31 },
    sand:    { color: '#d9b88a', roughness: 0.95, bump: 0.012, scale: 30, vary: 0.18, sparkle: 0.15 },
    water:   { color: '#0c2f40', roughness: 0.06, metalness: 0.0, clearcoat: 1, clearcoatRoughness: 0.03, bump: 0.05, scale: 0.9, ior: 1.33 },
    skin:    { color: '#d9a184', roughness: 0.52, bump: 0.002, scale: 60, vary: 0.1, roughVar: 0.3, sss: 0.5, sssCol: '#ff5a3a', sheen: 0.25, sheenColor: '#ffd0c0', sheenRoughness: 0.6, clearcoat: 0.08, clearcoatRoughness: 0.5 },
    feather: { color: '#17191f', roughness: 0.6, bump: 0.006, scale: 46, vary: 0.25, roughVar: 0.3, sheen: 1, sheenColor: '#aab4d0', sheenRoughness: 0.42 },
    fur:     { color: '#8a6a4a', roughness: 0.9, bump: 0.012, scale: 70, vary: 0.4, sheen: 1, sheenColor: '#e8d0b0', sheenRoughness: 0.7, sss: 0.3, sssCol: '#ffb070' },
    wet:     { color: '#d8a0a0', roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.12, bump: 0.004, scale: 34, vary: 0.2, sss: 0.6, sssCol: '#ff3b2a' },
    cornea:  { color: '#ffffff', roughness: 0.02, clearcoat: 1, clearcoatRoughness: 0.02, transparent: true, opacity: 0.05, ior: 1.38 },
    horn:    { color: '#e08a2a', roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.25, bump: 0.003, scale: 30, vary: 0.2 },
    leaf:    { color: '#3f7a3a', roughness: 0.55, bump: 0.004, scale: 25, vary: 0.3, sss: 0.7, sssCol: '#b6ff5a', side: 2 },
    glow:    { color: '#000000', emissive: '#ffffff', emissiveIntensity: 4, roughness: 1 },
    // clothing and props (styles/_skin.js has the woven micro-normal): cloth has a sheen lobe, leather a waxy coat
    cloth:   { color: '#3d4a5e', roughness: 0.88, sheen: 1, sheenColor: '#8f9cb3', sheenRoughness: 0.5, vary: 0.08, scale: 30, patch: 'weave', weave: 0.6, weaveScale: 1600 },
    knit:    { color: '#4d5d72', roughness: 0.95, sheen: 1, sheenColor: '#d6b89c', sheenRoughness: 0.75, vary: 0.12, scale: 24, patch: 'weave', weave: 0.7, weaveScale: 1100 },
    leather: { color: '#4a2c1e', roughness: 0.46, clearcoat: 0.35, clearcoatRoughness: 0.42, bump: 0.003, scale: 160, vary: 0.18, roughVar: 0.35 },
    steel:   { color: '#c4c8ce', roughness: 0.3, metalness: 1, bump: 0.002, scale: 80, roughVar: 0.2 },
    gold:    { color: '#e2b04f', roughness: 0.22, metalness: 1, bump: 0.0015, scale: 80, roughVar: 0.15 },
    // glass and water that refract (stage 17): three's transmission — the opaque world drawn once more behind them and
    // bent through their thickness by the index of refraction
    glass:   { color: '#ffffff', roughness: 0.03, metalness: 0, transmission: 1, ior: 1.5, thickness: 0.006, specularIntensity: 1, env: true },
    glasswater: { color: '#ffffff', roughness: 0.02, metalness: 0, transmission: 1, ior: 1.33, thickness: 0.07, attenuationColor: '#cfe8f2', attenuationDistance: 0.35, env: true },
  };
  const INJECT_KEYS = ['bump', 'scale', 'vary', 'roughVar', 'sss', 'sssCol', 'sparkle', 'world', 'env', 'thick', 'uid']; // uid: a material of its own (one a shot changes over time)
  const PHYSICAL = ['clearcoat', 'sheen', 'ior', 'transmission', 'iridescence'];
  /**
   * A material by kind with overrides: mat('skin', { color: '#8d5a3c' }). Cached; vertexColors when asked. A texture
   * (map) is keyed by its name. `patch: 'skin' | 'weave'` adds a shader patch of Reel.real.patches (styles/_skin.js).
   */
  function mat(kind, over) {
    const o = Object.assign({}, MATS[kind] || MATS.matte, over),
      key = kind + JSON.stringify(over || {}, (k, v) => (v && v.isTexture ? 'tex:' + v.name : v));
    let m = G.mats.get(key);
    if (m) return m;
    const patch = o.patch && (REAL.patches || {})[o.patch];
    if (o.patch && !patch) throw new Error(`material patch "${o.patch}" is unknown (have: ${Object.keys(REAL.patches || {}).join(', ')})`);
    const std = {};
    for (const k in o) if (!INJECT_KEYS.includes(k) && !(patch && patch.keys.includes(k))) std[k] = o[k];
    for (const k of ['color', 'emissive', 'sheenColor', 'attenuationColor']) if (std[k] != null) std[k] = new T3.Color(std[k]);
    if (std.side === 2) std.side = T3.DoubleSide;
    // The physical lobes (clear coat, sheen) and image-based reflections cost about as much again as the base
    // material, so only the materials that show them pay for them: a snowfield is lit by the sun and the sky alone.
    const physical = PHYSICAL.some(k => std[k]);
    m = physical ? new T3.MeshPhysicalMaterial(std) : new T3.MeshStandardMaterial(std);
    m.userData.env = o.env == null ? physical || (o.metalness || 0) > 0.5 || (o.roughness == null ? 1 : o.roughness) < 0.5 : !!o.env;
    const u = {
      uBump: { value: o.bump || 0 },
      uScale: { value: o.scale || 1 },
      uVar: { value: o.vary || 0 },
      uRoughVar: { value: o.roughVar || 0 },
      uSSS: { value: o.sss || 0 },
      uSSSCol: { value: new T3.Color(o.sssCol || '#ffffff') },
      uSparkle: { value: o.sparkle || 0 },
      uRWorld: { value: o.world ? 1 : 0 },
      uKeyDir: G.uKeyDir,
      uKeyCol: G.uKeyCol,
      tNoise: G.uNoise,
    };
    if (patch) Object.assign(u, patch.uniforms(T3, o));
    const flags = (o.bump || o.vary || o.roughVar ? '#define R_NOISE\n' : '') + (o.bump ? '#define R_BUMP\n' : '') + (o.sss ? '#define R_SSS\n' : '') + (o.sss && o.thick ? '#define R_THICK\n' : '') + (o.sparkle ? '#define R_SPARKLE\n' : '') + (patch ? `#define ${patch.define}\n` : '');
    if (flags) m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, u);
      // a thickness per vertex (o.thick: the mesh carries a `thick` attribute, 0 thick … 1 a thin edge of flesh: an ear,
      // a nostril's wing, a lip's rim) scales the light that comes through from behind
      sh.vertexShader =
        (o.sss && o.thick ? 'attribute float thick; varying float vThick;\n' : '') + 'varying vec3 vRP; uniform float uRWorld;\n' +
        sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vRP = uRWorld > 0.5 ? (modelMatrix * vec4(position, 1.0)).xyz : position;' + (o.sss && o.thick ? ' vThick = thick;' : ''));
      sh.fragmentShader =
        `${flags}${o.sss && o.thick ? 'varying float vThick;\n' : ''}varying vec3 vRP; uniform float uBump, uScale, uVar, uRoughVar, uSSS, uSparkle, uRWorld; uniform vec3 uSSSCol, uKeyDir, uKeyCol; ${NOISE_TEX}\n` +
        sh.fragmentShader
          .replace(
            '#include <color_fragment>',
            `#include <color_fragment>
            #ifdef R_NOISE
              // Detail finer than a pixel cannot be drawn, only flickered: as a pixel grows to cover more of a noise cell
              // (distance, grazing angles) the detail fades to its mean, so a slow camera move does not make the ground crawl.
              vec3 rq = vRP * uScale * 0.25; float rw = length(fwidth(rq));
              vec2 rN = mix(vec2(0.5), texture(tNoise, rq).rg, vec2(1.0 - smoothstep(0.013, 0.032, rw), 1.0 - smoothstep(0.009, 0.022, rw)));
              diffuseColor.rgb *= 1.0 + uVar * (rN.x - 0.5) * 2.0;
            #endif`,
          )
          .replace(
            '#include <roughnessmap_fragment>',
            `#include <roughnessmap_fragment>
            #ifdef R_NOISE
              roughnessFactor = clamp(roughnessFactor + uRoughVar * (rN.y - 0.5), 0.045, 1.0);
            #endif`,
          )
          .replace(
            '#include <normal_fragment_maps>',
            `#include <normal_fragment_maps>
            #ifdef R_BUMP
            { float hh = rN.x * 0.7 + rN.y * 0.3; vec3 sp = -vViewPosition, dp1 = dFdx(sp), dp2 = dFdy(sp); float dhx = dFdx(hh), dhy = dFdy(hh);
              vec3 r1 = cross(dp2, normal), r2 = cross(normal, dp1); float det = dot(dp1, r1);
              float near = uRWorld > 0.5 ? smoothstep(0.7, 3.0, length(vViewPosition)) : 1.0; // ground right under the lens: the relief would show the noise volume's grain
              normal = normalize(abs(det) * normal - uBump * near * sign(det) * (dhx * r1 + dhy * r2)); }
            #endif`,
          )
          .replace(
            '#include <lights_fragment_end>',
            `#include <lights_fragment_end>
            #ifdef R_SSS
            { float ndl = dot(normal, uKeyDir), wrap = max(0.0, (ndl + uSSS) / (1.0 + uSSS)) - max(0.0, ndl);
              float back = pow(max(0.0, dot(-geometryViewDir, uKeyDir)), 3.0) * (1.0 - abs(dot(normal, geometryViewDir)));
              #ifdef R_THICK
              back *= 0.3 + 2.4 * vThick; back += pow(max(0.0, dot(-geometryViewDir, uKeyDir)), 1.5) * vThick * 0.6; // thin flesh glows when backlit, thick skin barely
              #endif
              reflectedLight.directDiffuse += uKeyCol * uSSSCol * diffuseColor.rgb * (wrap * 0.55 + back * uSSS * 0.7) * RECIPROCAL_PI; }
            #endif
            #ifdef R_SPARKLE
            { vec3 gq = vRP * 9.7 + 0.37; vec2 gl2 = texture(tNoise, gq).rg; float tw = smoothstep(0.73, 0.8, gl2.y) * smoothstep(0.5, 0.62, gl2.x) * (1.0 - smoothstep(0.008, 0.02, length(fwidth(gq))));
              tw *= smoothstep(1.2, 3.5, length(vViewPosition)); // glitter is a far-field effect: up close it would show the noise volume's own grain
              totalEmissiveRadiance += uKeyCol * uSparkle * tw * pow(max(0.0, sin(dot(geometryViewDir, vec3(37.0, 51.0, 43.0)) + gl2.x * 300.0)), 4.0) * 1.6 * max(dot(normal, uKeyDir), 0.0); }
            #endif`,
          );
      if (patch) sh.fragmentShader = patch.apply(sh.fragmentShader, T3);
      if (patch && patch.vertex) sh.vertexShader = patch.vertex(sh.vertexShader);
    };
    m.customProgramCacheKey = () => 'reely-real:' + flags;
    m.envMapIntensity = 1;
    m.userData.made = [kind, over || {}]; // how it was made: a coat groom remakes it with the coat patch (hair() below)
    m.userData.u = u; // its uniforms: a floor that gets wet in the rain moves its mirror (stage 17)
    G.mats.set(key, m);
    return m;
  }

  // ── the ground: contact shadows and a planar mirror ──────────────────────
  // Every set's floor carries this patch. Contact: the subjects that stand on the ground are drawn once a frame from
  // under the floor, looking up, into a small map of how close each point of them is to it (Reel.real: the contact pass);
  // the floor darkens under them by that closeness, sharp at the soles and widely blurred under the body — the occlusion
  // a shadow map cannot resolve. Mirror: the world drawn from the camera reflected in the floor plane (the mirror pass),
  // blended in by Fresnel and by how polished the floor is (`mirror` 0…1); where nothing stands above the floor the
  // reflection is the environment's own, as before.
  (REAL.patches = REAL.patches || {}).ground = {
    define: 'R_GROUND',
    keys: ['patch', 'mirror', 'contact'],
    uniforms: (T3, o) => ({
      tContact: G.uContactT, tContactW: G.uContactW, uContactVP: G.uContactVP, uContactK: G.uContactK, uContactAmt: { value: o.contact == null ? 1 : o.contact },
      tMirror: G.uMirrorT, uMirrorVP: G.uMirrorVP, uMirrorOn: G.uMirrorOn, uMirrorAmt: { value: o.mirror || 0 },
    }), // prettier-ignore
    vertex: vs => 'varying vec3 vGround;\n' + vs.replace('#include <project_vertex>', 'vGround = (modelMatrix * vec4(transformed, 1.0)).xyz;\n#include <project_vertex>'),
    apply: fs =>
      'uniform sampler2D tContact, tContactW, tMirror; uniform mat4 uContactVP, uMirrorVP; uniform float uContactK, uContactAmt, uMirrorOn, uMirrorAmt; varying vec3 vGround;\n' +
      fs.replace(
        '#include <opaque_fragment>',
        `{ vec4 cp = uContactVP * vec4(vGround, 1.0); vec2 cu = cp.xy * 0.5 + 0.5;
          float inb = step(0.0, cu.x) * step(cu.x, 1.0) * step(0.0, cu.y) * step(cu.y, 1.0);
          float c1 = texture2D(tContact, cu).r, c2 = texture2D(tContactW, cu).r;
          float occ = 1.0 - clamp(uContactK * uContactAmt * (c1 * c1 * c1 * c1 + 4.5 * c2), 0.0, 0.9) * inb;
          if (uMirrorAmt * uMirrorOn > 0.0) { vec4 mp = uMirrorVP * vec4(vGround, 1.0); vec2 mu = mp.xy / mp.w * 0.5 + 0.5;
            vec4 mc = texture2D(tMirror, mu); float fr = 0.04 + 0.96 * pow(1.0 - clamp(dot(normal, geometryViewDir), 0.0, 1.0), 5.0);
            outgoingLight = mix(outgoingLight, mc.rgb, clamp(mc.a, 0.0, 1.0) * clamp(uMirrorAmt * uMirrorOn * (0.18 + 1.6 * fr), 0.0, 0.95)); }
          outgoingLight *= occ; } // after the reflection: the body under-lights what the floor mirrors too (specular occlusion)
        #include <opaque_fragment>`,
      ),
  };

  // ── sets: the ground and the far distance ────────────────────────────────
  const mesh = (geo, material, o = {}) => {
    const m = new T3.Mesh(geo, material);
    m.castShadow = o.cast !== false;
    m.receiveShadow = o.receive !== false;
    if (o.at) m.position.fromArray(o.at);
    if (o.rot) m.rotation.fromArray(o.rot);
    if (o.scale) typeof o.scale === 'number' ? m.scale.setScalar(o.scale) : m.scale.fromArray(o.scale);
    return m;
  };
  /** A large ground plane; height(x, z) displaces it (drifts, dunes, swell). */
  function terrain(material, height, size = 90, seg = 150) {
    const g = new T3.PlaneGeometry(size, size, seg, seg);
    g.rotateX(-PI / 2);
    if (height) {
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) p.setY(i, height(p.getX(i), p.getZ(i)));
      g.computeVertexNormals();
    }
    return mesh(g, material, { cast: false });
  }
  /** Rounded boulders / ice blocks / dunes scattered behind the subject, out of focus. */
  function scatter(grp, seed, n, make, o = {}) {
    const r = rng(seed);
    for (let i = 0; i < n; i++) {
      const a = r.range(-1.25, 1.25),
        d = r.range(o.near || 9, o.far || 38),
        s = r.range(o.min || 0.6, o.max || 2.6) * (0.5 + d / 24);
      const m = make(r, s);
      m.position.set(Math.sin(a) * d, (o.sink == null ? -0.25 : o.sink) * s, -Math.cos(a) * d + 2);
      m.rotation.y = r.range(0, TAU);
      grp.add(m);
    }
  }
  /** Smooth normals for a triangle soup: corners that started at the same place (keys[i]) share one normal. */
  function smoothNormals(g, keys) {
    const p = g.attributes.position,
      acc = new Map(),
      a = new T3.Vector3(),
      b = new T3.Vector3(),
      c = new T3.Vector3(),
      nrm = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i += 3) {
      a.fromBufferAttribute(p, i);
      b.fromBufferAttribute(p, i + 1).sub(a);
      c.fromBufferAttribute(p, i + 2).sub(a);
      b.cross(c);
      for (let k = 0; k < 3; k++) {
        const v = acc.get(keys[i + k]);
        if (v) v.add(b);
        else acc.set(keys[i + k], b.clone());
      }
    }
    for (let i = 0; i < p.count; i++) {
      const v = acc.get(keys[i]).clone().normalize();
      nrm[i * 3] = v.x;
      nrm[i * 3 + 1] = v.y;
      nrm[i * 3 + 2] = v.z;
    }
    g.setAttribute('normal', new T3.BufferAttribute(nrm, 3));
  }
  function lump(material, r, s, squash = 0.6) {
    const g = new T3.IcosahedronGeometry(1, 3),
      p = g.attributes.position,
      sd = Math.floor(r() * 9999),
      key = [];
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        y = p.getY(i),
        z = p.getZ(i),
        k = 0.72 + noise.fbm3(x * 1.3 + 9, y * 1.3 + 5, z * 1.3, { seed: sd }) * 0.6;
      key.push(Math.round(x * 1e4) + ',' + Math.round(y * 1e4) + ',' + Math.round(z * 1e4));
      p.setXYZ(i, x * k, y * k * squash, z * k);
    }
    smoothNormals(g, key);
    return mesh(g, material, { scale: s });
  }
  /** An angular, frost-split rock: a coarse solid pulled out of shape, left faceted. */
  function crag(material, r, s) {
    const g = new T3.IcosahedronGeometry(1, 1),
      p = g.attributes.position,
      sd = Math.floor(r() * 9999);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 0.55 + noise.n3(x * 1.9 + 3, y * 1.9, z * 1.9 + 7, sd) * 1.0; // prettier-ignore
      p.setXYZ(i, x * k, y * k * 1.25 + 0.3, z * k * 0.8);
    }
    g.computeVertexNormals();
    return mesh(g, material, { scale: s });
  }
  // prettier-ignore
  Object.assign(REAL.sets, {
    studio: { about: 'a seamless dark studio floor that fades into the backdrop', fog: 0.012, build(grp) {
      grp.add(terrain(mat('matte', { color: '#3a3d45', roughness: 0.55, clearcoat: 0.25, clearcoatRoughness: 0.4, world: 1, bump: 0.003, scale: 3, roughVar: 0.2, patch: 'ground', mirror: 0.18 }), null, 160, 1)); } },
    void: { about: 'no ground: the subject floats in dark haze', fog: 0.02, floating: true, build() {} },
    snow: { about: 'a snowfield with drifts and far hills', fog: 0.014, build(grp, seed) {
      const h = (x, z) => (noise.fbm2(x * 0.07 + 40, z * 0.07 + 11, { seed }) - 0.5) * 1.5 * clamp((Math.hypot(x, z) - 2.2) / 7) + (noise.fbm2(x * 0.9, z * 0.9, { seed: seed + 3 }) - 0.5) * 0.05;
      grp.add(terrain(mat('snow', { world: 1, patch: 'ground' }), h, 110, 190));
      scatter(grp, seed + 1, 8, (r, s) => lump(mat('snow', { world: 1 }), r, s * 2.2, 0.3), { near: 26, far: 60, min: 1.5, max: 3.4, sink: -0.1 }); } },
    ice: { about: 'polished sea ice with broken blocks behind', fog: 0.012, build(grp, seed) {
      grp.add(terrain(mat('ice', { world: 1, roughness: 0.2, bump: 0.006, scale: 1.4, patch: 'ground', mirror: 0.45 }), null, 160, 1));
      scatter(grp, seed + 1, 12, (r, s) => lump(mat('ice', { world: 1 }), r, s, 0.9), { near: 8, far: 40 }); } },
    sand: { about: 'desert dunes', fog: 0.009, build(grp, seed) {
      const h = (x, z) => (noise.fbm2(x * 0.045 + 7, z * 0.045 + 3, { seed, octaves: 3 }) - 0.5) * 3.4 * clamp((Math.hypot(x, z) - 2.5) / 9) + Math.sin(x * 1.7 + noise.n2(x * 0.2, z * 0.2, seed) * 6) * 0.018;
      grp.add(terrain(mat('sand', { world: 1, patch: 'ground' }), h, 120, 190)); } },
    rock: { about: 'a dark stony plain: split rocks and boulders, stones in the gravel', fog: 0.009, build(grp, seed) {
      // a gravel floor with low swells, and faceted (not rounded) rocks at every distance, so it never reads as sand
      const h = (x, z) => (noise.fbm2(x * 0.18, z * 0.18, { seed }) - 0.5) * 0.12 * clamp((Math.hypot(x, z) - 1.6) / 3) + (noise.n2(x * 6, z * 6, seed + 5) - 0.5) * 0.03;
      grp.add(terrain(mat('rock', { world: 1, color: '#3e3a37', scale: 9, vary: 0.7, roughVar: 0.3, bump: 0.035, patch: 'ground' }), h, 110, 170));
      const stone = r => mat('rock', { color: ['#5a544d', '#4a4642', '#6a6157', '#3f3b38'][Math.floor(r() * 4)], scale: 3, vary: 0.45, bump: 0.05 });
      scatter(grp, seed + 1, 12, (r, s) => crag(stone(r), r, s * 1.3), { near: 7, far: 32, min: 0.6, max: 1.6, sink: 0.35 });
      scatter(grp, seed + 2, 34, (r, s) => crag(stone(r), r, s), { near: 2.2, far: 9, min: 0.07, max: 0.3, sink: 0.4 });
      scatter(grp, seed + 3, 60, (r, s) => crag(stone(r), r, s), { near: 1.6, far: 6, min: 0.025, max: 0.07, sink: 0.4 }); } },
    tundra: { about: 'wind-packed snow with dark rocks standing out of it', fog: 0.016, build(grp, seed) {
      const h = (x, z) => (noise.fbm2(x * 0.06 + 20, z * 0.06 + 4, { seed }) - 0.5) * 0.9 * clamp((Math.hypot(x, z) - 2.2) / 7) + (noise.fbm2(x * 0.8, z * 0.8, { seed: seed + 3 }) - 0.5) * 0.05;
      grp.add(terrain(mat('snow', { world: 1, patch: 'ground' }), h, 110, 190));
      scatter(grp, seed + 1, 18, (r, s) => crag(mat('rock', { color: '#46505f', scale: 2.2 }), r, s), { near: 11, far: 42, min: 0.45, max: 1.3, sink: 0.3 }); } },
    water: { about: 'open water to the horizon, slow swell', fog: 0.01, animate(grp, t) { grp.children[0].position.x = (t * 0.25) % 8; }, build(grp) {
      grp.add(terrain(mat('water', { world: 1, patch: 'ground', mirror: 0.7, contact: 0 }), null, 400, 1)); } },
  });

  // ── built-in subjects (the organic library is styles/_models.js) ─────────
  // prettier-ignore
  {
    REAL.subject('sphere',  { about: 'a polished ball',                 height: 1.6, build: ({ T3, mat, o }) => ({ root: mesh(new T3.SphereGeometry(0.8, 96, 64), mat(o.material || 'plastic', { color: o.color || '#c8452e' }), { at: [0, 0.8, 0] }) }) });
    REAL.subject('cube',    { about: 'a rounded block',                 height: 1.5, build: ({ T3, mat, o }) => ({ root: mesh(new T3.BoxGeometry(1.5, 1.5, 1.5, 4, 4, 4), mat(o.material || 'plastic', { color: o.color || '#2e7fc8' }), { at: [0, 0.75, 0], rot: [0, 0.6, 0] }) }) });
    REAL.subject('glass', {
      about: 'a drinking glass of water: clear glass that bends what stands behind it, the water inside bending it again (stage 17). options: { fill: 0…1 (0.6), kind: tumbler | pane (a standing pane of old, wavy glass in a frame) }',
      height: 0.13,
      wide: 0.9,
      sizeOf: o => (o.kind === 'pane' ? 1.25 : 0.13),
      focus: [0, 0.07, 0],
      focusOf: o => (o.kind === 'pane' ? [0, 0.7, 0] : [0, 0.07, 0]),
      build: ({ T3, mat, o }) => {
        const root = new T3.Group(),
          glassy = m => {
            m.castShadow = false;
            m.userData.cast = false;
            m.userData.glass = true;
            return m;
          };
        if (o.kind === 'pane') {
          root.add(glassy(mesh(new T3.BoxGeometry(0.8, 1.1, 0.012, 1, 1, 1), mat('glass', { thickness: 0.05, bump: 0.0035, scale: 5, ior: 1.52 }), { at: [0, 0.7, 0], cast: false })));
          const wood = mat('matte', { color: '#5a3f2a', roughness: 0.6, vary: 0.2, scale: 20 });
          for (const [w, h, x, y] of [[0.9, 0.06, 0, 0.12], [0.9, 0.06, 0, 1.28], [0.05, 1.2, -0.425, 0.7], [0.05, 1.2, 0.425, 0.7]]) root.add(mesh(new T3.BoxGeometry(w, h, 0.05), wood, { at: [x, y, 0] }));
          for (const x of [-0.3, 0.3]) root.add(mesh(new T3.BoxGeometry(0.06, 0.12, 0.3), wood, { at: [x, 0.06, 0] }));
          return { root };
        }
        // a tumbler: the wall's profile turned on a lathe — out at the foot, up the side, over the lip and down inside
        const P = (a, b) => new T3.Vector2(a, b),
          H = 0.13,
          ro = y => 0.034 + (0.005 * y) / H,
          wall = [P(0.0001, 0), P(0.033, 0), P(0.034, 0.003), P(ro(H), H - 0.002), P(ro(H) - 0.0015, H), P(ro(H) - 0.003, H - 0.002), P(ro(0.014) - 0.003, 0.014), P(0.0001, 0.014)];
        root.add(glassy(mesh(new T3.LatheGeometry(wall, 64), mat('glass'), { cast: false })));
        const fill = clamp(o.fill == null ? 0.6 : +o.fill);
        if (fill > 0.02) {
          const top = 0.0145 + fill * (H - 0.03),
            water = [P(0.0001, 0.0145), P(ro(0.0145) - 0.0033, 0.0145), P(ro(top) - 0.0033, top), P(0.0001, top)];
          root.add(glassy(mesh(new T3.LatheGeometry(water, 64), mat('glasswater'), { cast: false })));
        }
        return { root };
      },
    });
    REAL.subject('boulder', { about: 'a weathered rock',                height: 1.4, build: ({ mat, rng }) => { const m = lump(mat('rock'), rng, 1.05, 0.72); m.position.y = 0.62; return { root: m }; } });
    REAL.subject('iceberg', { about: 'a block of blue ice',             height: 1.6, build: ({ mat, rng }) => { const m = lump(mat('ice'), rng, 1.1, 0.95); m.position.y = 0.72; return { root: m }; } });
    REAL.subject('orb',     { about: 'a glowing sphere (a light source)', height: 1.2, floating: true, build: ({ T3, mat, o }) => ({ root: mesh(new T3.SphereGeometry(0.5, 48, 32), mat('glow', { emissive: o.color || '#ffd9a0', emissiveIntensity: 6 }), { at: [0, 1.2, 0], cast: false }) }) });
  }

  // ── particles ────────────────────────────────────────────────────────────
  // prettier-ignore
  Object.assign(REAL.particles, {
    snow:   { about: 'falling snow, big soft flakes near the lens',  n: 1800, box: [22, 12, 26], vel: [0.35, -1.1, 0.1], sway: 0.35, size: [0.018, 0.05],  color: 'lit',  alpha: 0.95 },
    dust:   { about: 'motes that only show inside the light',        n: 1500, box: [16, 9, 18],  vel: [0.03, 0.02, 0],   sway: 0.5,  size: [0.008, 0.022], color: 'key',  alpha: 0.9, add: true, shadowed: 1, twinkle: 0.5 },
    light:  { about: 'slow drifting points of light (bokeh)',        n: 260,  box: [20, 11, 24], vel: [0, 0.05, 0],      sway: 0.7,  size: [0.02, 0.06],   color: 'warm', alpha: 0.85, add: true, twinkle: 0.8 },
    mist:   { about: 'low drifting fog banks',                       n: 90,   box: [34, 2.2, 30], vel: [0.25, 0, 0.04],  sway: 0.4,  size: [3.2, 7.5],     color: 'fog',  alpha: 0.07 },
    rain:   { about: 'fine fast rain',                               n: 2600, box: [18, 12, 20], vel: [0.6, -9, 0],      sway: 0.02, size: [0.008, 0.016], color: 'lit',  alpha: 0.5 },
    embers: { about: 'rising sparks',                                n: 320,  box: [9, 9, 9],    vel: [0.1, 0.7, 0],     sway: 0.5,  size: [0.012, 0.035], color: '#ff8a3a', alpha: 1, add: true, twinkle: 1 },
    blizzard: { about: 'wind-driven snow in streaks: a storm (add `snow` for the big soft flakes)', n: 3200, box: [26, 13, 28], vel: [6.5, -2.4, 1.2], sway: 0.25, size: [0, 0], color: 'lit', alpha: 0.6, streak: 0.022 },
    spores: { about: 'floating pollen / plankton, close to the lens', n: 420, box: [10, 7, 10],  vel: [0.02, 0.03, 0.01], sway: 0.6, size: [0.012, 0.03],  color: 'lit',  alpha: 0.7 },
  });
  /**
   * Fur for a mesh: fur(mesh, { length, droop, wind, freq, lean, thin, gloss, tip, lenAt(x, y, z) → 0…1 }).
   * Returns the shell stack to add next to the mesh (same geometry, same transform). `lenAt` shortens or removes
   * the fur per vertex (a face, the skin around an eye). The number of shells follows the quality tier.
   */
  function fur(base, o = {}) {
    // `geometry`: a coarser copy of the coat's shape for the shells. The shells only need the outline and the normals,
    // and they are drawn up to 24 times: a quarter of the triangles is most of the cost of a wide shot saved.
    const src = o.geometry || base.geometry,
      n = G.Q.shells,
      g = new T3.InstancedBufferGeometry(),
      pos = src.attributes.position,
      key = 'fur' + (o.key || ''),
      U = v => ({ value: v });
    g.index = src.index;
    for (const k of ['position', 'normal', 'color']) g.setAttribute(k, src.attributes[k]);
    if (!src.userData[key]) {
      const a = new Float32Array(pos.count);
      for (let i = 0; i < pos.count; i++) a[i] = o.lenAt ? clamp(o.lenAt(pos.getX(i), pos.getY(i), pos.getZ(i))) : 1;
      src.userData[key] = new T3.BufferAttribute(a, 1);
    }
    g.setAttribute('aFur', src.userData[key]);
    g.setAttribute('aShell', new T3.InstancedBufferAttribute(Float32Array.from({ length: n }, (_, i) => i), 1)); // tips first: what they cover is not shaded again underneath
    g.instanceCount = n;
    const m = new T3.Mesh(
      g,
      new T3.ShaderMaterial({
        uniforms: {
          tNoise: G.uNoise, uLen: U(o.length || 0.05), uDroop: U(o.droop == null ? 0.35 : o.droop), uWind: U(o.wind == null ? 0.12 : o.wind), uTime: G.uTime,
          uFreq: U(o.freq || 3.2), uLean: U(o.lean == null ? 0.12 : o.lean), uThin: U(o.thin || 0.62), uGloss: U(o.gloss == null ? 1 : o.gloss), uTip: U(new T3.Color(o.tip || '#ffffff')),
          uKeyDir: G.uKeyDir, uKeyCol: G.uKeyCol, uAmbSky: G.uAmbSky, uAmbGnd: G.uAmbGnd, uPointPos: G.uPointPos, uPointCol: G.uPointCol, uFogCol: G.uFogCol, uFogDen: G.uFogDen,
          uShells: U(n),
        }, // prettier-ignore
        vertexShader: FRAG.fv,
        fragmentShader: FRAG.ff,
        vertexColors: true,
      }),
    );
    m.frustumCulled = false;
    m.castShadow = m.receiveShadow = false;
    m.userData.shell = true;
    m.userData.shells = n;
    m.userData.cast = false;
    m.position.copy(base.position);
    m.rotation.copy(base.rotation);
    m.scale.copy(base.scale);
    return m;
  }
  /**
   * A groom on a mesh (styles/_hair.js): hair(mesh, { style: 'short', color, … }) → the ribbons to add next to it (same
   * transform). The renderer picks strands or cards and how many each frame (Reel.real.hair.lod) and swings them.
   */
  function hair(base, spec) {
    const m = REAL.hair.mesh({ T3, G, tier: G.tier }, base, spec),
      bm = base && base.material,
      made = bm && !Array.isArray(bm) && bm.userData.made;
    // a coat: the skin it grows on becomes the coat's shading layer (the grain, the sheen along it, darker roots), unless
    // that material already carries a patch of its own (skin, cloth)
    if (m.userData.groom.coat && made && !made[1].patch && REAL.patches && REAL.patches.coat && spec.coatLayer !== false) base.material = mat(made[0], Object.assign({}, made[1], REAL.hair.coatOver(spec)));
    return m;
  }
  /** A weather cloud (stage 17): every particle has a rank, and only those under the cloud's density (uDensity 0…1) show —
   *  rain that starts is a few drops, then more. Clouds without it keep their shaders as they were. */
  const DENSITY_RANK = 'fract(aSeed.x * 7.31 + aSeed.y * 3.17 + aSeed.z * 1.93)';
  const withDensity = vs => '#define R_DENSITY\nuniform float uDensity;\n' + vs.replace(/\}\s*$/, `\n#ifdef R_DENSITY\n vA *= clamp((uDensity - ${DENSITY_RANK}) * 30.0 + 1.0, 0.0, 1.0);\n#endif\n}`);
  function particleCloud(def, seed) {
    if (def.streak) {
      // a blizzard: two vertices per flake (now, and a moment ago)
      const n = def.n,
        pos = new Float32Array(n * 6),
        sd = new Float32Array(n * 8),
        end = new Float32Array(n * 2),
        r = rng(seed);
      for (let i = 0; i < n; i++) {
        const a = [r(), r(), r()],
          b = [r(), r(), r(), r()];
        for (let k = 0; k < 2; k++) {
          pos.set(a, (i * 2 + k) * 3);
          sd.set(b, (i * 2 + k) * 4);
          end[i * 2 + k] = k;
        }
      }
      const g = new T3.BufferGeometry(),
        U = v => ({ value: v });
      g.setAttribute('position', new T3.BufferAttribute(pos, 3));
      g.setAttribute('aSeed', new T3.BufferAttribute(sd, 4));
      g.setAttribute('aEnd', new T3.BufferAttribute(end, 1));
      const l = new T3.LineSegments(
        g,
        new T3.ShaderMaterial({
          uniforms: Object.assign({ uTime: U(0), uStreak: U(def.streak), uSway: U(def.sway), uAlpha: U(def.alpha), uBox: U(new T3.Vector3().fromArray(def.box)), uOrigin: U(new T3.Vector3()), uVel: U(new T3.Vector3().fromArray(def.vel)), uColor: U(new T3.Color('#ffffff')) }, def.weather ? { uDensity: U(1) } : {}),
          vertexShader: def.weather ? withDensity(FRAG.lv) : FRAG.lv,
          fragmentShader: FRAG.lf,
          transparent: true,
          depthWrite: false,
        }),
      );
      l.frustumCulled = false;
      l.userData.def = def;
      return l;
    }
    const n = def.n,
      pos = new Float32Array(n * 3),
      sd = new Float32Array(n * 4),
      r = rng(seed);
    for (let i = 0; i < n * 3; i++) pos[i] = r();
    for (let i = 0; i < n * 4; i++) sd[i] = r();
    const g = new T3.BufferGeometry();
    g.setAttribute('position', new T3.BufferAttribute(pos, 3));
    g.setAttribute('aSeed', new T3.BufferAttribute(sd, 4));
    const U = v => ({ value: v });
    const p = new T3.Points(
      g,
      new T3.ShaderMaterial({
        uniforms: {
          uTime: U(0), uPx: U(1000), uFocus: U(5), uCocK: U(0), uMaxCoc: U(20), uSway: U(def.sway), uTwinkle: U(def.twinkle || 0), uSizeMin: U(def.size[0]), uSizeMax: U(def.size[1]),
          uShadowed: U(def.shadowed || 0), uAlpha: U(def.alpha), uBox: U(new T3.Vector3().fromArray(def.box)), uOrigin: U(new T3.Vector3(0, def.box[1] / 2 - 0.2, -2)), uVel: U(new T3.Vector3().fromArray(def.vel)),
          tLight: U(null), uLightVP: G.uLightVP, uColor: U(new T3.Color('#ffffff')), ...(def.weather ? { uDensity: U(1) } : {}),
        }, // prettier-ignore
        vertexShader: def.weather ? withDensity(FRAG.pv) : FRAG.pv,
        fragmentShader: FRAG.pf,
        transparent: true,
        depthWrite: false,
        blending: def.add ? T3.AdditiveBlending : T3.NormalBlending,
      }),
    );
    p.frustumCulled = false;
    p.userData.def = def;
    return p;
  }

  // ── camera moves ─────────────────────────────────────────────────────────
  // A move maps u (0 → 1 across the scene) to offsets from the base framing: dist ×, azimuth °, height ×, look-at lift.
  // prettier-ignore
  Object.assign(REAL.moves, {
    'push-in':  { about: 'slowly closer',                       f: u => ({ dist: lerp(1.22, 0.86, u), az: lerp(-3, 2, u) }) },
    'pull-out': { about: 'slowly back, revealing the place',    f: u => ({ dist: lerp(0.84, 1.3, u), az: lerp(2, -3, u) }) },
    drift:      { about: 'a sideways glide (parallax)',         f: u => ({ az: lerp(-9, 9, u), dist: lerp(1.04, 0.98, u) }) },
    orbit:      { about: 'a slow quarter-circle around',        f: u => ({ az: lerp(-26, 26, u) }) },
    rise:       { about: 'crane up from ground level',          f: u => ({ h: lerp(0.18, 1.5, u), dist: lerp(0.95, 1.08, u) }) },
    descend:    { about: 'crane down to eye level',             f: u => ({ h: lerp(2.1, 0.75, u), dist: lerp(1.15, 0.95, u) }) },
    'tilt-up':  { about: 'from the ground up to the subject',   f: u => ({ look: lerp(-0.55, 0.05, ease.ioSine(u)), dist: 1.02 }) },
    static:     { about: 'locked off; only the air moves',      f: () => ({}) },
    handheld:   { about: 'a breathing handheld frame',          f: u => ({ dist: lerp(1.02, 0.97, u) }), shake: 1 },
  });
  const SIZES = { wide: 0.2, full: 0.33, medium: 0.48, close: 0.8, macro: 1.45, portrait: 0.3, headshot: 0.56 }; // the subject's share of the frame height
  const HEAD_SIZES = { portrait: 1, headshot: 1 }; // …of the head's height, for a subject that has one (the cast): head and shoulders, the face
  const PORTRAIT_TURN = 22; // degrees: the three-quarter view of a portrait or headshot
  const VIEWS = { front: 0, '3/4': -1, 'three-quarter': -1, '3/4 short': -1, '3/4 broad': 1, profile: -80 / PORTRAIT_TURN };
  /** camera.angle → degrees: a number as written; a named view turned by the key's side (sun azimuth: + from the right). */
  function angleOf(a, L) {
    if (a == null) return 0;
    if (typeof a === 'number') return a;
    if (!(a in VIEWS)) throw new Error(`shot camera angle "${a}" is unknown (have: a number of degrees, ${Object.keys(VIEWS).join(', ')})`);
    const side = Math.sign(Math.sin(((L.sun[0] || 0) * PI) / 180)) || 1;
    return VIEWS[a] * side * PORTRAIT_TURN;
  }
  const FACE_SIZES = { close: 1, macro: 1, portrait: 1, headshot: 1 }; // sizes that put a person's face large: 50 mm or longer
  // A person framed by a named size: [bottom, top] of the body (× its height) that fills `fill` of the frame height —
  // a medium shot is waist up, a close-up chest up (other subjects keep SIZES: the whole subject).
  const PERSON_FRAMES = { medium: { part: [0.46, 1.04], fill: 0.86 }, close: { part: [0.64, 1.05], fill: 0.86 } };
  const PEOPLE = { man: 1, woman: 1, elder: 1, child: 1, face: 1 };
  /** A shot's subject spec that is a realistic person (the cast or the face; never the stylized body). */
  const isPersonSpec = s => !!s && !!PEOPLE[s.object] && !(REAL.cast && REAL.cast.useStylized && REAL.cast.useStylized(s.object, s.options || {}));
  const HEIGHTS = { low: 0.16, eye: 0.82, high: 1.7, top: 3.2 }; // camera height × subject height

  /**
   * Interaction (stage 15), written into the subjects' options where the scene file left them unwritten: in a shot with
   * two or more people, the one who speaks (`lips`) is the speaker — the others listen (`listen`: nods at the phrase
   * ends, the speaker's emotions mirrored, styles/_cast.js listenPlan) and look at the speaker, and the speaker looks at
   * the first listener; a speaker glances at each block of the scene as it lands (`glances`, from the block's slot); and
   * everyone flinches when a title ending in "!" lands or a slammed word of kinetic type hits (`flinch`). The shot's
   * `interact: false` leaves the people alone; an option set to false (listen, glance, flinch) turns that one off.
   */
  function interaction(S, subjects) {
    const C = REAL.cast;
    if (!C || !C.glancePlan) return;
    const people = subjects.map((sp, n) => (isPersonSpec(sp) ? n : -1)).filter(n => n >= 0);
    if (!people.length) return;
    const opts = n => {
      const s0 = (subjects[n] = Object.assign({}, subjects[n]));
      return (s0.options = Object.assign({}, s0.options || {}));
    };
    const speaker = people.find(n => (subjects[n].options || {}).lips);
    const listeners = speaker == null ? [] : people.filter(n => n !== speaker && !(subjects[n].options || {}).lips && (subjects[n].options || {}).listen !== false);
    for (const n of listeners) {
      const o = opts(n);
      o.listen = speaker;
      if (o.gaze == null) o.gaze = { subject: speaker };
    }
    if (speaker != null && listeners.length) {
      const o = opts(speaker);
      if (o.gaze == null) o.gaze = { subject: listeners[0] };
    }
    // the animals watch the speaker (stage 17): a dog, a cat or a horse turns its head to whoever speaks, looks away now and
    // then and flicks an ear on the stressed words (styles/_world.js watchPlan); options.watch: false leaves it be
    if (speaker != null && REAL.world)
      subjects.forEach((sp, n) => {
        if (!REAL.world.ANIMALS.includes(sp.object) || (sp.options || {}).watch != null) return;
        opts(n).watch = { subject: speaker, plan: REAL.world.watchPlan(S.words, (S.seed('watch') >>> 0) % 100000 + n * 131, (S.dur || 30) + 2) };
      });
    // glances: the speaker's eyes go to a block as it lands
    const def = S.def || {},
      blocks = (def.blocks || (def.block ? [def.block] : [])).filter(b => b && typeof b === 'object');
    if (speaker != null && blocks.length) {
      const o = opts(speaker);
      if (o.glance !== false && !(Array.isArray(o.gaze) && Array.isArray(o.gaze[0]))) {
        const at = v => (typeof v === 'number' ? v : typeof v === 'string' ? S.at(v) : null);
        o.glances = C.glancePlan(blocks.map(b => ({ t: b.land != null ? at(b.land) : b.at != null ? at(b.at) : 1.0 * (S.timeScale || 1), slot: b.slot || 'full' })));
      }
    }
    // the flinch: a title that lands with a "!", or the slammed words of kinetic type
    const times = [],
      ti = R.titleOf ? R.titleOf(S.i) : null;
    if (ti && ti.enter !== 'none' && /!\s*\**\s*$/.test(String(ti.text || ''))) times.push((ti.at || 0) + 0.3);
    const kin = def.kinetic || blocks.find(b => b.type === 'kinetic');
    if (kin && (kin === 'slam' || kin.style === 'slam') && Array.isArray(S.words)) for (const w of S.words) if (/\*/.test(String(w.w || ''))) times.push(w.t0 - 0.05 + 0.12);
    if (times.length)
      for (const n of people) {
        const o = opts(n);
        if (o.flinch == null) o.flinch = times.slice().sort((a, b) => a - b);
      }
  }
  /** The shot of scene S, normalised once: subjects, set, light, particles, camera, focus track. */
  /**
   * The coverage across the cuts (styles/_grammar.js, stage 8): every scene's people and written camera angle, planned
   * once for the video — the 180° rule and the eyeline match of a single after a two-shot. → GR.plan()[i].
   */
  function shotPeople(raw) {
    const d = (typeof raw === 'string' ? REAL.parse(raw).shot : raw) || {},
      subs = (d.subject == null ? [] : Array.isArray(d.subject) ? d.subject : [d.subject]).map(x => (typeof x === 'string' ? { object: x } : x || {})),
      cam = typeof d.camera === 'string' ? { move: d.camera } : d.camera || {},
      people = subs.filter(x => REAL.grammar.PEOPLE.includes(x.object) && !x.prop).map(x => ({ id: REAL.grammar.idOf(x), x: Array.isArray(x.at) ? x.at[0] : null }));
    let angle = null;
    if (cam.angle != null) {
      try {
        angle = angleOf(cam.angle, REAL.lights[(Array.isArray(d.light) ? (d.light[0] || [])[1] : d.light) || 'studio'] || REAL.lights.studio);
      } catch (e) {
        angle = null;
      }
    }
    return { people, angle, line: d.line };
  }
  function coverageShots(v) {
    return ((v && v.scenes) || []).map(sc => {
      const raw = sc && typeof sc === 'object' ? sc.shot : null;
      if (!raw) return null;
      try {
        return shotPeople(raw);
      } catch (e) {
        return null;
      }
    });
  }
  function coverageOf(i) {
    if (!G.coverage) G.coverage = REAL.grammar.plan(coverageShots(R._video));
    return G.coverage[i] || {};
  }
  function shotOf(S) {
    if (G.shots[S.i]) return G.shots[S.i];
    const raw = S.def.shot || null,
      d = (typeof raw === 'string' ? REAL.parse(raw).shot : raw) || {},
      mood = (S.def.bg && S.def.bg.mood) || S.def.bg || 'day';
    const one = s => {
      const c = typeof s === 'string' ? { object: s } : Object.assign({}, s);
      // a likeness (stage 24, //@likeness … consent=yes): the measured tone, hair, eyes and shape under the written options
      if (c.options && c.options.likeness && REAL.cast && REAL.cast.withLikeness) c.options = REAL.cast.withLikeness(c.options, REAL.cast.likeness());
      return c;
    };
    const subjects = (d.subject == null ? [] : Array.isArray(d.subject) ? d.subject : [d.subject]).map(one);
    for (const s of subjects) if (s.model && !s.object && REAL.gltf) s.object = REAL.gltf.subject(s.model, s); // a model file (styles/_gltf.js)
    for (const s of subjects) if (!REAL.subjects[s.object]) throw new Error(`scene ${S.i + 1}: shot names the subject "${s.object}", which is not in the library (have: ${Object.keys(REAL.subjects).join(', ')})`);
    const cam = typeof d.camera === 'string' ? { move: d.camera } : Object.assign({}, d.camera),
      setDef = REAL.sets[d.set || 'studio'] || {}, // a built set names the light it is shot in and the air it holds (styles/_sets.js)
      part = d.particles == null ? (raw ? (setDef.air ? [setDef.air] : []) : ['light']) : (Array.isArray(d.particles) ? d.particles : [d.particles]).filter(Boolean).map(p => (typeof p === 'string' ? { type: p } : p)),
      WD = REAL.world,
      lightTrack = WD.lightTrack(d.light, t => S.at(t)), // stage 17: keys of rigs, blended over the scene (a sunset)
      names = { light: (lightTrack ? lightTrack[0][1] : d.light) || setDef.light || MOOD_LIGHT[mood] || 'day', set: d.set || (raw ? 'studio' : 'studio'), move: cam.move || (raw ? 'push-in' : 'drift'), look: d.look || 'natural' };
    for (const [what, table] of [['light', 'lights'], ['set', 'sets'], ['move', 'moves'], ['look', 'looks']])
      if (!REAL[table][names[what]]) throw new Error(`scene ${S.i + 1}: shot ${what === 'move' ? 'camera' : what} "${names[what]}" is unknown (have: ${Object.keys(REAL[table]).join(', ')})`); // prettier-ignore
    const particles = part.map(p => (typeof p === 'string' ? { type: p } : p));
    for (const p of particles) if (!REAL.particles[p.type]) throw new Error(`scene ${S.i + 1}: shot particles "${p.type}" is unknown (have: ${Object.keys(REAL.particles).join(', ')})`);
    const size = cam.size == null ? (raw ? 'medium' : 'wide') : cam.size,
      faces = subjects.length && isPersonSpec(subjects[0]) && [].concat(size).some(v => FACE_SIZES[v] || (typeof v === 'number' && v >= 0.7)),
      frac = v => (typeof v === 'number' ? v : SIZES[v] || SIZES.full);
    // focus: a target, or a track of [time | '@word', target] — every change is a rack centred on its time
    let ft = d.focus == null ? [[0, raw && subjects.length ? 'subject' : 'near']] : Array.isArray(d.focus) && Array.isArray(d.focus[0]) ? d.focus.map(([t, v]) => [S.at(t), v]) : [[0, d.focus]];
    // the key word (stage 8): a say with a *starred* word and a shot that writes no focus opens on the foreground (or the
    // distance) and racks onto the subject as the word is said — the lens finds the subject on the line's key word
    const key = d.focus == null && raw && subjects.length && isPersonSpec(subjects[0]) ? REAL.grammar.keyWord(S.def.say) : null;
    let keyAt = null;
    if (key) {
      try {
        keyAt = S.at('@' + key);
      } catch (e) {
        keyAt = null;
      }
      if (keyAt != null && keyAt >= 0.7) {
        const from = setDef.fg && d.foreground !== false && !faces ? 'foreground' : 'background';
        ft = [[0, from], [keyAt - 0.25, 'subject']];
      } else keyAt = null;
    }
    // the coverage (stage 8): a single after a two-shot of the same people looks toward where the partner stood, from a
    // camera turned a little to that side; a pair keeps its screen sides (the 180° rule)
    const cov = raw && d.line !== false ? coverageOf(S.i) : {};
    if (cov.eyeline && subjects.length === 1 && isPersonSpec(subjects[0])) {
      const s0 = (subjects[0] = Object.assign({}, subjects[0])),
        o = (s0.options = Object.assign({}, s0.options || {})),
        def0 = REAL.subjects[s0.object],
        h = (def0.sizeOf ? def0.sizeOf(o) : def0.height || 1.6) * (s0.scale || 1) * (def0.scale || 1);
      if (s0.turn == null) s0.turn = 16 * cov.eyeline; // the body turns a little toward the partner
      if (o.gaze == null) o.gaze = { at: [cov.eyeline * 0.42 * h, 0.93 * h, 0.75 * h] }; // the eyes find the partner's, just off the lens
    }
    if (raw && d.interact !== false) interaction(S, subjects);
    ft.sort((a, b) => a[0] - b[0]);
    // the world alive (stage 17, styles/_world.js): weather cues, the set's lamps on a switch (or following a light track
    // into the night), a screen lighting the lead's face, breath vapour in the cold
    const at = t => S.at(t),
      weather = WD.weatherCues(d.weather, at),
      practical = WD.switches(d.practical, at);
    for (const k of WD.kinds(weather)) if (!REAL.particles[WD.WEATHER[k].particles]) throw new Error(`scene ${S.i + 1}: weather "${k}" has no particles`);
    return (G.shots[S.i] = {
      lightTrack,
      grade: d.grade,
      weather,
      practical,
      lamps: practical ? 'switch' : lightTrack && lightTrack.some(k => k[1] !== lightTrack[0][1]) ? 'rig' : null,
      wetting: !!weather && WD.kinds(weather).some(k => WD.WEATHER[k].wets),
      screen: WD.screenSpec(d.screen, at),
      cold: WD.coldOf(d, weather),
      raw: !!raw,
      subjects,
      L: Object.assign({}, REAL.lights[names.light], REAL.looks[names.look], d.grade),
      // the light rig's own grade (a written grade included, the look left out): what a skin pixel keeps under a strong look
      L0: Object.assign({}, REAL.lights[names.light], d.grade),
      protect: d.protect != null ? +d.protect : REAL.looks[names.look].protect != null ? REAL.looks[names.look].protect : PROTECT,
      lightName: names.light,
      lookName: names.look,
      setName: names.set,
      set: REAL.sets[names.set],
      move: REAL.moves[names.move],
      particles,
      lens: Math.max(faces ? 50 : 0, cam.lens || (raw ? 85 : 50)), // never a wide lens on a face: 50 mm at the least
      sizeName: typeof size === 'string' ? size : null,
      fstop: cam.fstop || (raw ? 4 : 1.4),
      size: Array.isArray(size) ? size.map(frac) : [frac(size), frac(size)],
      head: [].concat(size).some(v => HEAD_SIZES[v]), // portrait / headshot: the lens frames the first subject's head
      // degrees around the subject, or a named view: 'front', '3/4' (the camera on the key's far side — short lighting, the
      // lit cheek turns away and the face gets its depth), '3/4 broad' (on the key's side), 'profile'
      angle: cam.angle == null && cov.angle != null ? cov.angle : angleOf(cam.angle, REAL.lights[names.light]),
      coverage: cov,
      keyWord: keyAt == null ? null : { word: key, at: keyAt },
      moveName: names.move,
      // the operator's hands (styles/_grammar.js): a number 0…1 as written; else a handheld move 0.6 and every other moving
      // shot with a person in the lead the subtle hold (set in worldFor, once the lead is known); a static shot none
      handheld: cam.handheld,
      height: cam.height == null ? 'eye' : cam.height,
      amount: cam.amount == null ? 1 : cam.amount,
      rack: cam.rack || 0.9,
      focus: ft,
      haze: d.haze,
      gobo: d.gobo || null,
      exposure: d.exposure || 0,
      contact: d.contact, // false: no contact shadows
      reflections: d.reflections, // false: no floor mirror; a number scales it
      foreground: d.foreground, // false: no foreground layer
      graphics: (Array.isArray(d.graphics) ? d.graphics : d.graphics ? [d.graphics] : []).map(g => (typeof g === 'string' ? { type: g } : g)), // stage 18: light in the air
    });
  }

  // ── world building (once per scene, on first use) ────────────────────────
  function skyMaterial() {
    const U = v => ({ value: v });
    return new T3.ShaderMaterial({
      side: T3.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: { uZen: U(new T3.Color()), uHor: U(new T3.Color()), uGnd: U(new T3.Color()), uSunDir: U(new T3.Vector3(0, 1, 0)), uSunCol: U(new T3.Color()), uDisc: U(1), uStars: U(0), uCloud: U(0), uAurora: U(0), uTime: U(0) },
      vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: FRAG.sky,
    });
  }
  const sunDir = L => {
    const az = (L.sun[0] * PI) / 180,
      el = (L.sun[1] * PI) / 180;
    return new T3.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)); // az 0 → +z (behind the camera)
  };
  /** A studio rig's softbox as a choice between two values: a, b as written for a rig with or without one; between them
   *  for a light track's blend of the two (stage 17). */
  const sbx = (L, a, b) => {
    const v = +L.softbox || 0;
    return v >= 1 ? a : v <= 0 ? b : lerp(b, a, v);
  };
  function setSky(m, L, disc) {
    const u = m.uniforms;
    u.uZen.value.set(L.zen);
    u.uHor.value.set(L.hor);
    u.uGnd.value.set(L.gnd);
    u.uSunDir.value.copy(sunDir(L));
    u.uSunCol.value.set(L.key).multiplyScalar(sbx(L, 0.25, 1));
    u.uDisc.value = disc ? sbx(L, 0, 1) : 0;
    u.uStars.value = L.stars || 0;
    u.uCloud.value = L.cloud == null ? sbx(L, 0, 0.5) : L.cloud;
    u.uAurora.value = L.aurora || 0;
  }
  /** Image-based light for a rig: the same sky, plus soft boxes for the studio rigs. Cached per rig. */
  function envFor(name, L) {
    if (G.envs[name]) return G.envs[name];
    const sc = new T3.Scene(),
      m = skyMaterial();
    setSky(m, L, false);
    sc.add(new T3.Mesh(new T3.SphereGeometry(50, 32, 16), m));
    if (L.softbox) {
      const sd = sunDir(L),
        box = (dir, size, i, col) => {
          const b = new T3.Mesh(new T3.PlaneGeometry(size, size), new T3.MeshBasicMaterial({ color: new T3.Color(col).multiplyScalar(i), side: T3.DoubleSide }));
          b.position.copy(dir).multiplyScalar(20);
          b.lookAt(0, 0, 0);
          sc.add(b);
        };
      box(sd, 16, 7, L.key);
      box(new T3.Vector3(-sd.x, 0.5, -Math.abs(sd.z) - 0.6).normalize(), 10, 3.5 * L.rim, L.hor === '#0b0c10' ? '#8fb0ff' : '#cfe0ff');
    }
    const rt = G.pmrem.fromScene(sc, 0.02, 0.1, 100, { size: 128 });
    return (G.envs[name] = rt.texture);
  }
  /** Off-screen shapes between the key light and the subject: their shadows are what the haze shows as shafts. */
  function gobo(kind, dir) {
    const g = new T3.Group(),
      m = new T3.MeshBasicMaterial({ color: 0x000000, colorWrite: false, depthWrite: false }); // seen only by the shadow and light-depth passes
    const bar = (x, y, w, h) => {
      const b = new T3.Mesh(new T3.BoxGeometry(w, h, 0.05), m);
      b.position.set(x, y, 0);
      b.castShadow = true;
      g.add(b);
    };
    if (kind === 'blinds') for (let i = -9; i <= 9; i++) bar(0, i * 0.62, 16, 0.4);
    else if (kind === 'window') {
      for (let i = -2; i <= 2; i++) bar(i * 2.2, 0, 0.5, 9);
      for (let i = -2; i <= 2; i++) bar(0, i * 2.2, 11, 0.5);
      bar(-9, 0, 6, 16), bar(9, 0, 6, 16), bar(0, 9.5, 24, 6), bar(0, -9.5, 24, 6);
    } else {
      const r = rng(77); // 'leaves': a canopy of blobs
      for (let i = 0; i < 70; i++) bar(r.range(-8, 8), r.range(-8, 8), r.range(0.5, 2.2), r.range(0.5, 2.2));
    }
    g.position.copy(dir).multiplyScalar(11).add(new T3.Vector3(0, 1, 0));
    g.lookAt(0, 1, 0);
    return g;
  }
  function worldFor(S) {
    if (G.worlds[S.i]) return G.worlds[S.i];
    const sh = shotOf(S),
      grp = new T3.Group(),
      seed = S.seed('real') >>> 0,
      w = { grp, sh, parts: [], subs: [], center: new T3.Vector3(0, 0.8, 0), height: 1.6, floating: !!sh.set.floating, floors: [], mirrorAmt: 0, practical: null, uid: 'scene' + S.i, seedW: (S.seed('world') >>> 0) % 100000, weatherParts: [], vapour: [], wets: null };
    sh.set.build(grp, seed % 100000, setKit(sh, w));
    // the floors (the meshes with the ground patch): hidden in the mirror pass, and how polished the most polished is
    grp.traverse(o => {
      const made = o.isMesh && o.material && o.material.userData && o.material.userData.made;
      if (made && made[1].patch === 'ground') {
        o.userData.floor = true;
        w.floors.push(o);
        w.mirrorAmt = Math.max(w.mirrorAmt, made[1].mirror || 0);
      }
    });
    let top = 0;
    // Subjects without an `at` stand side by side, as far apart as their own widths need (plus a small gap), centred.
    const tall = (d, s) => (d.sizeOf ? d.sizeOf(s.options || {}) : d.height || 1.6), // a cast member's height follows its options (a child)
      widths = sh.subjects.map(s => { const d = REAL.subjects[s.object]; return tall(d, s) * (s.scale || 1) * (d.scale || 1) * (d.wide || 0.8); }),
      gap = 0.12 * Math.max(...sh.subjects.map(s => { const d = REAL.subjects[s.object]; return tall(d, s) * (s.scale || 1) * (d.scale || 1); }), 0),
      span = widths.reduce((a, b) => a + b, 0) + gap * Math.max(0, widths.length - 1),
      lay = [];
    widths.reduce((x, wd, i) => ((lay[i] = x + wd / 2), x + wd + gap), -span / 2);
    // stage 16: the sitters take the set's places in turn (REAL.cast.standsOf: the soundscape walks the same paths)
    const stands = REAL.cast && REAL.cast.standsOf ? REAL.cast.standsOf(sh.subjects, sh.set, isPersonSpec) : null;
    sh.subjects.forEach((s, n) => {
      const def = REAL.subjects[s.object],
        o16 = (s.options && typeof s.options === 'object' && s.options) || {},
        k = (s.scale || 1) * (def.scale || 1),
        // stage 16 (styles/_cast.js): a seat or an edge of the set (pose 'sit' | 'lean'), a walk along the floor
        place = stands ? stands[n].place : null,
        at0 = place ? [place.at[0], 0, place.at[1]] : s.at || [lay[n], 0, 0],
        walkSpec = REAL.cast && isPersonSpec(s) && o16.walk ? REAL.cast.walkSpecOf(o16.walk, at0, s, S, k) : null,
        key = s.object + JSON.stringify(s.options || {}),
        ctx = { T3, mat, mesh, lump, fur, hair, rng: rng(seed + n * 31), o: s.options || s, noise, R, real: REAL, S, spin: s.spin || 0, place, walkSpec },
        made = def.build(ctx),
        holder = new T3.Group(),
        at = walkSpec ? [walkSpec.to[0], 0, walkSpec.to[1]] : at0;
      holder.add(made.root);
      holder.position.set(at[0], at.length > 2 ? at[1] : 0, at[at.length > 2 ? 2 : 1] || 0);
      if (def.floating || w.floating) holder.position.y += w.floating && !def.floating ? 0.35 : 0;
      holder.scale.setScalar(k);
      holder.rotation.y = place ? place.turn : walkSpec ? walkSpec.face1 || 0 : (((s.turn == null ? def.turn || 0 : s.turn)) * PI) / 180;
      // a subject that stands on the ground is seen by the contact pass (layer 1): its solid meshes, not its hair or glass
      const grounded = !def.floating && !w.floating && sh.contact !== false;
      holder.traverse(o => {
        if (o.isMesh && o.userData.cast !== false && o.material && !o.material.transparent) o.castShadow = true;
        if (o.isMesh && !o.userData.shell) o.receiveShadow = true;
        if (grounded && o.isMesh && !o.userData.shell && !o.userData.groom && !o.userData.glass && o.material && !o.material.transparent && !o.material.isShaderMaterial) o.layers.enable(1);
      });
      grp.add(holder);
      const hs = tall(def, s) * k,
        // a seated person is framed by the head's height over the floor (the hips on the seat, the trunk above them)
        h = place && place.pose === 'sit' ? (place.y + (REAL.cast.SIT.hip + 0.47 * hs / k) ) * k : hs,
        focus = new T3.Vector3(...((def.focusOf && def.focusOf(s.options || {})) || def.focus || [0, (def.height || 1.6) * 0.62, 0])).multiplyScalar(k);
      if (h !== hs) focus.y -= hs - h;
      w.subs.push({ def, made, holder, spec: s, key, idleSeed: ctx.idleSeed == null ? null : ctx.idleSeed, grounded, height: h, width: hs * (def.wide || 0.8), prop: !!(s.prop || made.light), base: holder.position.clone(), turn: holder.rotation.y, focus, walk: made.walk || null });
      top = Math.max(top, h);
    });
    if (w.subs.length) {
      // The frame is built around the cast: every subject except the props (a subject that gives light, such as a star,
      // or one marked `prop: true`) — a prop beside the hero must not pull the lens off it. Two subjects of different
      // kinds (a chick and its egg) are both cast, so both stay in the frame.
      const real = w.subs.filter(x => !x.prop),
        cast = real.length ? real : [w.subs[0]],
        c = new T3.Vector3(),
        x0 = Math.min(...cast.map(x => x.base.x - x.width / 2)),
        x1 = Math.max(...cast.map(x => x.base.x + x.width / 2));
      cast.forEach(s => c.add(s.base));
      c.multiplyScalar(1 / cast.length);
      c.x = (x0 + x1) / 2;
      top = Math.max(...cast.map(x => x.height));
      w.height = top;
      w.width = x1 - x0;
      w.center.set(c.x, c.y + top * 0.5, c.z);
      w.aim = cast[0].focus.clone().add(cast[0].base); // where the lens looks: the first subject's point of interest…
      if (cast.length > 1) w.aim.x = c.x; // …centred on the whole cast
      // what a coverage angle (modules/edit.js) frames anew: the lead, how many share the frame, the aim before a size's
      w.lead = cast[0];
      w.castN = cast.length;
      w.aimCast = w.aim.clone();
      const hd = cast[0].made.head;
      if (sh.head && hd && hd.node) {
        // portrait / headshot: the lens frames the head (styles/_cast.js and a model's build say where it is)
        cast[0].holder.updateWorldMatrix(true, true);
        w.head = { node: hd.node, at: new T3.Vector3(...hd.at), span: hd.span * hd.node.getWorldScale(new T3.Vector3()).y };
        w.aim = hd.node.localToWorld(w.head.at.clone());
      }
      // a person in the lead: the lens focuses on the near eye, a medium shot is waist up and a close-up chest up
      if (isPersonSpec(cast[0].spec) && !cast[0].spec.model) {
        w.person = cast[0];
        w.eyes = [];
        cast[0].holder.traverse(o => o.userData && o.userData.eyeR && w.eyes.push(o));
        const pf = !w.head && cast.length === 1 && PERSON_FRAMES[sh.sizeName];
        if (pf) {
          const h = cast[0].height;
          w.part = { span: (pf.part[1] - pf.part[0]) * h, fill: pf.fill };
          w.aim = cast[0].base.clone();
          w.aim.y += ((pf.part[0] + pf.part[1]) / 2) * h;
        }
      }
    } else w.aim = w.center.clone();
    buildGraphics(S, w); // the shot's graphics in the air (stage 18): none unless shot.graphics names them
    // what a person's cornea mirrors (styles/_models.js eyeball, shaped): the rig's own `catch`, the window a gobo frames,
    // a softbox, or the sun as a disc
    const L0 = sh.L;
    w.catchSrc = L0.catch || (sh.gobo === 'window' ? { shape: 'window', size: [0.09, 0.13] } : L0.softbox ? { shape: 'box', size: [0.1, 0.125] } : { shape: 'disc', size: [0.05, 0.05] });
    // gaze: { subject: n } looks at subject n's head (or its point of interest)
    w.heads = n => {
      const sub = w.subs[n];
      if (!sub) return null;
      const hd = sub.made.head;
      if (hd && hd.node) return hd.node.localToWorld(new T3.Vector3(...hd.at));
      return sub.focus.clone().add(sub.holder.position);
    };
    sh.particles.forEach((p, n) => {
      const def = Object.assign({}, REAL.particles[p.type], p.amount != null ? { n: Math.round(REAL.particles[p.type].n * p.amount) } : null),
        cloud = particleCloud(def, seed + 500 + n);
      grp.add(cloud);
      w.parts.push(cloud);
    });
    // weather (stage 17): a cloud for each kind the cues bring, showing as many of its particles as the weather's level
    for (const kind of REAL.world.kinds(sh.weather)) {
      const base = REAL.particles[REAL.world.WEATHER[kind].particles],
        most = Math.max(1, ...sh.weather.map(c => c.kinds[kind] || 0)),
        cloud = particleCloud(Object.assign({}, base, { n: Math.round(base.n * most), weather: kind }), seed + 700 + w.weatherParts.length);
      grp.add(cloud);
      w.parts.push(cloud);
      w.weatherParts.push({ cloud, kind, most });
    }
    // breath vapour (stage 17): a puff stream at the mouth of every person and animal in a cold shot
    if (sh.cold > 0)
      w.subs.forEach((sub, n) => {
        const name = sub.spec.object;
        if (!(PEOPLE[name] || REAL.world.ANIMALS.includes(name))) return;
        const v = vapourFor(sub, S, seed + 900 + n * 17);
        grp.add(v.pts);
        w.vapour.push(v);
      });
    if (sh.gobo) grp.add((w.gobo = gobo(sh.gobo, sunDir(sh.L))));
    // everything that must not write depth: particles, glass, and the gobo (which only the light may see)
    w.soft = [];
    w.envMats = [];
    w.furs = [];
    w.grooms = [];
    w.subs.forEach(sub => sub.holder.traverse(o => o.userData && (o.userData.shell ? w.furs.push({ mesh: o, sub }) : o.userData.groom && w.grooms.push({ mesh: o, sub }))));
    grp.traverse(o => {
      if (o.isMesh && o.material && o.material.userData.env && !w.envMats.includes(o.material)) {
        w.envMats.push(o.material);
        o.material.envMap = envFor(sh.lightName, sh.L); // set before the first compile
      }
      if (o.isPoints || o.isLineSegments || o.userData.shell || o.userData.groom || o.userData.glass || (o.isMesh && o.material && (o.material.transparent || o.material.depthWrite === false))) w.soft.push(o);
    });
    // the foreground element is placed for the shot's own camera: a scene cut into angles (coverage) keeps it out, as a
    // pillar beside one lens would stand in front of another
    if (sh.set.fg && sh.foreground !== false && w.subs.length && !hasCoverage(S)) placeForeground(S, w, setKit(sh, w));
    grp.visible = false;
    G.scene.add(grp);
    return (G.worlds[S.i] = w);
  }
  /**
   * Breath vapour for one subject (stage 17): a point cloud of styles/_world.js's puffs, refilled at every pose from the
   * mouth (a person's: below the eyes and a little in front; an animal's: at the muzzle) and the body's own breath — a
   * person's idle breath (Reel.real.cast.breathAt, the seed the body draws) and the words it speaks, an animal's breathing.
   */
  function vapourFor(sub, S, seed) {
    const n = REAL.world.PUFF.n,
      g = new T3.BufferGeometry(),
      U = v => ({ value: v });
    g.setAttribute('position', new T3.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('aSize', new T3.BufferAttribute(new Float32Array(n), 1));
    g.setAttribute('aAlpha', new T3.BufferAttribute(new Float32Array(n), 1));
    const pts = new T3.Points(
      g,
      new T3.ShaderMaterial({ uniforms: { uPx: U(1000), uFocus: U(5), uCocK: U(0), uMaxCoc: U(20), uColor: U(new T3.Color('#ffffff')) }, vertexShader: FRAG.vv, fragmentShader: FRAG.vf, transparent: true, depthWrite: false }),
    );
    pts.frustumCulled = false;
    pts.userData.vapour = true;
    const name = sub.spec.object,
      o = sub.spec.options || {},
      animal = REAL.world.ANIMALS.includes(name),
      rate = { cat: 1.6, horse: 0.9, dog: 1.2 }[name] || 1.2,
      words = o.lips && Array.isArray(S.words) ? S.words : null,
      bseed = sub.idleSeed == null ? 7 : sub.idleSeed,
      breath = animal ? t => 0.5 + 0.5 * Math.sin(t * rate) : t => REAL.cast.breathAt(t, bseed, 0),
      eyes = [];
    sub.holder.traverse(x => x.userData && x.userData.eyeR && eyes.push(x));
    return { sub, pts, eyes, animal, seed, flow: t => REAL.world.exhaleAt(breath, t, words), last: null };
  }
  /** Where a subject breathes out from, in the world, and which way its face points (flat). */
  function mouthOf(v) {
    const sub = v.sub,
      hd = sub.made.head,
      ry = sub.holder.rotation.y,
      f = _v().set(Math.sin(ry), 0, Math.cos(ry)),
      span = hd && hd.node ? hd.span * hd.node.getWorldScale(_v()).y : 0.23 * sub.holder.scale.x;
    if (v.eyes.length >= 2) {
      const mid = _v(),
        ax = _v();
      for (const e of v.eyes) {
        mid.add(e.getWorldPosition(_v()));
        ax.add(_v().set(0, 0, 1).transformDirection(e.matrixWorld));
      }
      mid.multiplyScalar(1 / v.eyes.length);
      ax.y = 0;
      if (ax.lengthSq() > 1e-6) f.add(ax.normalize()).normalize(); // half the body's facing, half the face's
      return v.animal ? { p: mid.addScaledVector(f, 0.5 * span).add(_v().set(0, -0.14 * span, 0)), f, span } : { p: mid.addScaledVector(f, 0.06 * span).add(_v().set(0, -0.3 * span, 0)), f, span };
    }
    if (hd && hd.node) return { p: hd.node.localToWorld(_v().fromArray(hd.at)).addScaledVector(f, 0.35 * span), f, span };
    return { p: sub.holder.position.clone().add(sub.focus), f, span };
  }
  /** Refill every vapour cloud of world w for time t (positions in the world, sizes in metres, alphas). */
  function updateVapour(w, t) {
    for (const v of w.vapour) {
      const m = mouthOf(v),
        k = Math.max(0.3, m.span / 0.23), // a child's breath is smaller, a horse's larger
        side = _v().crossVectors(m.f, _v().set(0, 1, 0)).normalize(),
        list = REAL.world.puffs(v.flow, t, v.seed),
        G0 = v.pts.geometry,
        P = G0.attributes.position.array,
        Z = G0.attributes.aSize.array,
        A = G0.attributes.aAlpha.array,
        amt = w.sh.cold;
      A.fill(0);
      for (const q of list) {
        const i = q.j;
        P[i * 3] = m.p.x + (m.f.x * q.off[0] + side.x * q.off[2]) * k;
        P[i * 3 + 1] = m.p.y + q.off[1] * k;
        P[i * 3 + 2] = m.p.z + (m.f.z * q.off[0] + side.z * q.off[2]) * k;
        Z[i] = q.size * k;
        A[i] = clamp(q.a * 0.26 * amt, 0, 0.5);
      }
      G0.attributes.position.needsUpdate = G0.attributes.aSize.needsUpdate = G0.attributes.aAlpha.needsUpdate = true;
      v.last = { flow: +v.flow(t).toFixed(4), puffs: list.length, mouth: [m.p.x, m.p.y, m.p.z] };
    }
  }
  /** What a set's build (styles/_sets.js) works with: the renderer's own makers and the shot it is built for. */
  function setKit(sh, w) {
    return {
      T3, mat, mesh, terrain, lump, crag, scatter, rng, noise, sh, L: sh.L, lightName: sh.lightName,
      texture: (k, name, tw, th, draw, rep) => REAL.setKit.texture(k, name, tw, th, draw, rep),
      floor: (material, size) => { const f = terrain(material, null, size || 60, 1); f.userData.floor = true; return f; },
      practical: p => (w.practical = p), // a lamp of the set: the shot's point light when no subject gives light
      // stage 17: the lamps change over the scene ('switch': on a word; 'rig': with a light track into the night) — the set
      // builds them at full and registers its glowing materials with the practical (glow: [{ mat, off, on }]); a floor
      // that gets wet in the rain registers its dry and wet looks (wets: [{ mat, dry, wet }])
      lamps: sh.lamps, uid: w.uid, wetting: sh.wetting,
      wets: list => (w.wets = (w.wets || []).concat(list)),
    }; // prettier-ignore
  }
  /**
   * The foreground layer: the set's `fg` element (a wall edge, a pillar, a shelf upright) close to the lens at one side of
   * the frame, out of focus. Placed once, from the camera at the scene's middle — a world object, so a move past it shows
   * parallax. Its inner edge sits at 80 % of the frame's half-width; it never casts a shadow and the haze ignores it.
   * Not in a shot closer than 1.4 m (a face fills the frame: nothing fits between it and the lens).
   */
  function placeForeground(S, w, k) {
    const c = camState(S, w, S.dur / 2);
    if (c.dist < 1.4) return;
    const fwd = new T3.Vector3().subVectors(c.aim, c.pos);
    fwd.y = 0;
    fwd.normalize();
    const right = new T3.Vector3(-fwd.z, 0, fwd.x),
      d = clamp(c.dist * 0.3, 0.6, 6),
      hw = d * Math.tan((c.fov * PI) / 360) * (W / H),
      side = (S.seed('real-fg') >>> 0) % 2 ? 1 : -1,
      g = w.sh.set.fg(k);
    g.position.copy(c.pos).addScaledVector(fwd, d).addScaledVector(right, side * hw * 0.8);
    g.position.y = 0;
    g.rotation.y = Math.atan2(-fwd.x, -fwd.z);
    g.scale.x = side; // local +x always points out of the frame
    g.traverse(o => {
      o.castShadow = false;
      o.userData.fg = true;
    });
    w.grp.add(g);
    w.fg = g;
  }

  // ── the edit inside a scene (modules/edit.js, stage 20): coverage angles and punch-ins ──
  /** Whether scene S cuts between angles (a realistic insert's own world never does). */
  function hasCoverage(S) {
    const sc = S.def;
    return !!(R.edit && S.i < R.SCENES && sc && sc.coverage != null && sc.coverage !== false);
  }
  /** The edit at scene time tf: null, or { frame (the angle's framing, null for the shot's own), zoom (a punch), id }. */
  function editOf(S, w, tf) {
    if (!R.edit || !(S.i < R.SCENES)) return null;
    const sc = S.def;
    if (!sc || ((sc.coverage == null || sc.coverage === false) && (sc.punch == null || sc.punch === false))) return null;
    const e = R.edit.at(S.i, tf);
    if (!e) return null;
    return { frame: e.angle == null ? null : angleFrame(w, e.angle, e.spec), zoom: e.zoom, angle: e.angle, id: e.id };
  }
  /** A coverage angle as the shot's camera with its view, size, lens and height changed — its framing, made once. */
  function angleFrame(w, k, raw) {
    if (!w.frames) w.frames = [];
    if (w.frames[k]) return w.frames[k];
    const sh = w.sh,
      a = typeof raw === 'number' ? { angle: raw } : typeof raw === 'string' ? (raw in VIEWS ? { angle: raw } : { size: raw }) : raw || {},
      f = { head: w.head, part: w.part, aim: w.aim, size: sh.size, angle: sh.angle, lens: sh.lens, height: sh.height };
    if (a.size != null) {
      const sz = a.size,
        lead = w.lead,
        hd = lead && lead.made.head;
      f.size = [SIZES[sz], SIZES[sz]];
      f.head = f.part = null;
      f.aim = (w.aimCast || w.aim).clone();
      if (HEAD_SIZES[sz] && hd && hd.node) {
        lead.holder.updateWorldMatrix(true, true);
        f.head = { node: hd.node, at: new T3.Vector3(...hd.at), span: hd.span * hd.node.getWorldScale(new T3.Vector3()).y };
        f.aim = hd.node.localToWorld(f.head.at.clone());
      } else if (w.person && w.castN === 1 && PERSON_FRAMES[sz]) {
        const pf = PERSON_FRAMES[sz],
          h = lead.height;
        f.part = { span: (pf.part[1] - pf.part[0]) * h, fill: pf.fill };
        f.aim = lead.base.clone();
        f.aim.y += ((pf.part[0] + pf.part[1]) / 2) * h;
      }
      if (w.person && FACE_SIZES[sz]) f.lens = Math.max(50, f.lens); // never a wide lens on a face
    }
    if (a.angle != null) f.angle = angleOf(a.angle, REAL.lights[sh.lightName]);
    if (a.lens != null) f.lens = w.person && FACE_SIZES[a.size || sh.sizeName] ? Math.max(50, a.lens) : a.lens;
    if (a.height != null) f.height = a.height;
    return (w.frames[k] = f);
  }

  // ── camera + focus at a moment ───────────────────────────────────────────
  const _v = () => new T3.Vector3();
  /** The camera of scene S at time t (a shutter sample); tf is the frame's own time, which decides the edit's piece. */
  function camState(S, w, t, tf, noInto) {
    const sh = w.sh,
      ed = editOf(S, w, tf == null ? t : tf),
      F = ed && ed.frame,
      head = F ? F.head : w.head,
      part = F ? F.part : w.part,
      lens0 = F ? F.lens : sh.lens,
      size = F ? F.size : sh.size,
      height = F ? F.height : sh.height,
      u0 = clamp(t / (S.dur + 1)),
      u = lerp(u0, ease.ioSine(u0), 0.35), // a slow move never quite stops
      m = sh.move.f(lerp(0.5, u, sh.amount)),
      fov0 = 2 * Math.atan((H >= W ? 18 : (18 * H) / W) / lens0), // the 36 mm side of the sensor lies along the frame's long side (vertical at 9:16; across at 16:9)
      frac = part ? part.fill : lerp(size[0], size[1], u),
      span = head ? head.span : part ? part.span : Math.max(w.height, (w.width || 0) * (H / W) * 0.9),
      dist = (span / frac / (2 * Math.tan(fov0 / 2))) * (m.dist || 1),
      az = (((F ? F.angle : sh.angle) + (m.az || 0)) * PI) / 180,
      hk = typeof height === 'number' ? height : HEIGHTS[height] || HEIGHTS.eye,
      aim = (F ? F.aim : w.aim).clone(),
      // a punch-in: the lens gets longer where the camera stands — the frame closes in on the aim, the perspective stays
      lens = ed && ed.zoom !== 1 ? lens0 * ed.zoom : lens0,
      fov = lens === lens0 ? fov0 : 2 * Math.atan((H >= W ? 18 : (18 * H) / W) / lens);
    aim.y += (m.look || 0) * w.height;
    const pos = _v().set(aim.x + Math.sin(az) * dist, head ? aim.y + (hk - 0.82) * span * 0.6 + (m.h == null ? 0 : (m.h - 0.82) * span * 0.5) : w.floating ? aim.y + (hk - 0.82) * w.height * 0.6 : Math.max(0.12, (m.h == null ? hk : m.h) * w.height), aim.z + Math.cos(az) * dist);
    // the air moves: a little organic drift, more when handheld
    const k = (sh.move.shake ? 0.02 : 0.004) * dist,
      sd = S.i * 13;
    pos.x += noise.wob(t, sd + 1, sh.move.shake ? 0.9 : 0.25) * k;
    pos.y += noise.wob(t, sd + 2, sh.move.shake ? 1.1 : 0.3) * k * 0.7;
    aim.x += noise.wob(t, sd + 3, sh.move.shake ? 0.8 : 0.2) * k * 0.6;
    aim.y += noise.wob(t, sd + 4, sh.move.shake ? 1.0 : 0.22) * k * 0.5;
    // the operator's hands (styles/_grammar.js): a breath, a sway, a tremor — pan, tilt and roll about the lens
    const op = REAL.grammar.operatorAt(t, S.i * 131 + 17, handheldOf(sh, w));
    pos.y += op.lift;
    // into the diagram (stage 18): the cut into the next scene is `into` — past its end the camera flies at the target
    // (the head, a hand…) and comes to rest just short of it, the aim on it, while the cut opens the diagram from it
    const into = noInto ? null : intoOf(S);
    if (into && t > S.dur) {
      const at = intoPoint(S, w, into),
        P = at.P,
        u = clamp((t - S.dur) / into.dur),
        e = u * u * (3 - 2 * u),
        away = _v().subVectors(pos, P),
        d0 = away.length() || 1;
      pos.lerp(P.clone().addScaledVector(away, Math.min(1, at.stop / d0)), e);
      aim.lerp(P, clamp(e * 1.6));
      // the operator steadies as the lens closes in: the hands' turn fades with the distance
      const keep = 1 - e;
      op.pan *= keep;
      op.tilt *= keep;
      op.roll *= keep;
      return { pos, aim, fov: (fov * 180) / PI, dist: pos.distanceTo(aim) || dist, op, lens, edit: ed ? { angle: ed.angle, zoom: ed.zoom, id: ed.id } : null, intoP: P, intoK: e };
    }
    return { pos, aim, fov: (fov * 180) / PI, dist, op, lens, edit: ed ? { angle: ed.angle, zoom: ed.zoom, id: ed.id } : null };
  }
  /**
   * The `into` cut out of scene S (stage 18, modules/graphics.js): when the next scene's transition is
   * { type: 'into', target }, its target and length — else null. The cut runs past S's end, so the camera move does too.
   */
  function intoOf(S) {
    const v = R._video,
      nx = v && v.scenes && v.scenes[S.i + 1],
      tr = nx && nx.transition;
    if (!tr || typeof tr !== 'object' || tr.type !== 'into') return null;
    let dur = tr.duration;
    try {
      dur = R.internals.transitionFor(S.i + 1).duration;
    } catch (e) {
      dur = typeof dur === 'number' ? dur : 1.2;
    }
    return { target: tr.target == null ? 'head' : tr.target, dur: Math.max(0.05, dur || 1.2), stop: tr.stop == null ? null : +tr.stop };
  }
  /** Where the `into` cut flies to: the target in the world at the scene's end (posed once, then remembered). */
  function intoPoint(S, w, into) {
    const key = JSON.stringify([into.target, into.stop]);
    if (w.intoAt && w.intoAt.key === key) return w.intoAt;
    const c = camState(S, w, S.dur, null, true),
      cam = scratchCam();
    aimCam(cam, c);
    poseSubjects(S, w, S.dur, c, cam);
    G.posedAt = null;
    const P = anchorPoint(w, into.target, cam);
    // stop short of it: a head or an eye fills the frame; a hand, the body or a point at the subject's size
    const part = typeof into.target === 'string' ? into.target : into.target && into.target.part;
    let stop = into.stop;
    if (stop == null) {
      const hd = w.subs[0] && w.subs[0].made.head,
        span = w.head ? w.head.span : hd && hd.span ? hd.span * (hd.node ? hd.node.getWorldScale(_v()).y : 1) : w.height * 0.15;
      stop = /eye/.test(part || '') ? span * 0.6 : /head|face/.test(part || '') ? span * 1.5 : Math.max(0.25, w.height * 0.18);
    }
    return (w.intoAt = { key, P: P.clone(), stop });
  }
  /** How much of an operator's hands a shot carries (0…1): as written; a handheld move 0.6; static 0; else the subtle
   *  hold (0.25) when a person leads the shot, none for things. */
  function handheldOf(sh, w) {
    if (typeof sh.handheld === 'number') return clamp(sh.handheld);
    if (sh.handheld === false || sh.moveName === 'static') return 0;
    if (sh.moveName === 'handheld') return 0.6;
    const lead = w.subs && w.subs.find(x => !x.prop);
    return sh.raw && lead && isPersonSpec(lead.spec) ? REAL.grammar.SUBTLE : 0;
  }
  /** The distance to the eye of the lead person nearest the lens (autofocus on the near eye), or null. */
  function nearEye(w, c) {
    if (!w.eyes || !w.eyes.length) return null;
    let d = Infinity;
    for (const e of w.eyes) d = Math.min(d, c.pos.distanceTo(e.getWorldPosition(_v())));
    return d;
  }
  function focusDist(w, c, target) {
    if (target === 'subject' || target === 'eye' || target === 'eyes') {
      const d = nearEye(w, c);
      if (d != null) return d;
    }
    if (typeof target === 'number' && target < w.subs.length && Number.isInteger(target)) return c.pos.distanceTo(w.subs[target].focus.clone().add(w.subs[target].holder.position));
    if (typeof target === 'number') return target;
    if (Array.isArray(target)) return c.pos.distanceTo(_v().fromArray(target));
    if (target === 'background' || target === 'far') return c.dist * 4 + 12;
    if (target === 'foreground' || target === 'near') return Math.max(0.5, c.dist * 0.3);
    return c.pos.distanceTo(w.aim);
  }
  /** Focus distance at t: racks between the track's targets, eased, centred on each change (interpolated in 1/d — how a lens moves). */
  function focusAt(w, c, t) {
    const tr = w.sh.focus;
    let inv = 1 / focusDist(w, c, tr[0][1]);
    for (let i = 1; i < tr.length; i++) inv = lerp(inv, 1 / focusDist(w, c, tr[i][1]), ease.ioCubic(prog(t, tr[i][0] - w.sh.rack * 0.5, tr[i][0] + w.sh.rack * 0.5)));
    if (c.intoP) inv = lerp(inv, 1 / Math.max(0.05, c.pos.distanceTo(c.intoP)), c.intoK); // into the diagram: the lens holds the target
    return 1 / inv;
  }

  // ── graphics in the world (stage 18): anchors, projection, the glowing waveform ──
  // A 3D point of the shot by name: what a pin points at (modules/graphics.js), where an `into` cut flies to.
  const ANCHORS = (R.graphics && R.graphics.ANCHORS) || { subject: '', head: '', face: '', eye: '', eyes: '', hand: '', 'right hand': '', 'left hand': '', chest: '', hips: '', feet: '', waveform: '' }; // modules/graphics.js documents them
  REAL.ANCHORS = ANCHORS;
  const nearOf = (w, list) => (R.graphics && R.graphics.near ? R.graphics.near(w, list) : '');
  /** A target spec → { part, subject, offset, at } (a world point at: [x, y, z]), or throws with what to write. */
  function anchorSpec(target) {
    if (Array.isArray(target) && target.length === 3 && target.every(v => typeof v === 'number' && isFinite(v))) return { at: target };
    if (typeof target === 'string') {
      const m = /^(.*?)(?:\s+(\d+))?$/.exec(target.trim().toLowerCase());
      return { part: m[1], subject: m[2] ? +m[2] - 1 : 0, offset: null };
    }
    if (target && typeof target === 'object' && !Array.isArray(target)) return { part: target.part || 'subject', subject: target.subject == null ? 0 : +target.subject, offset: target.offset || null, at: target.at || null };
    throw new Error(`a 3D anchor is a name (${Object.keys(ANCHORS).join(', ')}), { subject: n, part, offset: [x, y, z] } or a point [x, y, z] in metres — got ${JSON.stringify(target)}`);
  }
  /** The problem with a target spec at build time ('' when it is fine). */
  REAL.anchorProblem = target => {
    let a;
    try {
      a = anchorSpec(target);
    } catch (e) {
      return e.message;
    }
    if (a.at && !(Array.isArray(a.at) && a.at.length === 3 && a.at.every(Number.isFinite))) return `at is a point [x, y, z] in metres — got ${JSON.stringify(a.at)}`;
    if (a.at && a.part == null) return '';
    if (a.part != null && !(a.part in ANCHORS)) {
      const names = Object.keys(ANCHORS);
      return `${JSON.stringify(a.part)} is not an anchor of the shot${nearOf(a.part, names)} (have: ${names.join(', ')}, a point [x, y, z] in metres, or { subject: n, part, offset })`;
    }
    if (a.offset != null && !(Array.isArray(a.offset) && a.offset.length === 3 && a.offset.every(Number.isFinite))) return `offset is [x, y, z] in metres — got ${JSON.stringify(a.offset)}`;
    if (!(Number.isInteger(a.subject) && a.subject >= 0)) return `subject is the subject's number from 0 (the lead) — got ${JSON.stringify(a.subject)}`;
    return '';
  };
  /** The world point a target names, with the subjects posed as they are now (seen from `cam`: the near eye). */
  function anchorPoint(w, target, cam) {
    const a = anchorSpec(target),
      out = _v();
    if (a.at && a.part == null) return out.fromArray(a.at);
    if (a.part === 'waveform') {
      const g = w.graphics && w.graphics[0];
      if (!g) throw new Error(`the anchor 'waveform' needs a waveform in the shot (shot.graphics: [{ type: 'waveform' }])`);
      g.mesh.parent.updateWorldMatrix(true, false);
      return g.mesh.parent.localToWorld(out.set(0, 0, 0));
    }
    const sub = w.subs[a.subject];
    if (!sub) {
      if (!w.subs.length) return out.copy(w.aim || w.center);
      throw new Error(`the anchor names subject ${a.subject}, and the shot has ${w.subs.length} (counted from 0)`);
    }
    sub.holder.updateWorldMatrix(true, true);
    let body = null,
      eyes = [];
    sub.holder.traverse(o => {
      if (!body && o.userData && o.userData.body) body = o.userData.body;
      if (o.userData && o.userData.eyeR != null && o.visible) eyes.push(o);
    });
    const at = n => (n ? n.getWorldPosition(_v()) : null),
      hd = sub.made.head,
      head = () => (hd && hd.node ? hd.node.localToWorld(new T3.Vector3(...hd.at)) : null),
      focus = () => sub.focus.clone().add(sub.holder.position);
    let p = null;
    switch (a.part) {
      case 'head':
      case 'face':
        p = head();
        break;
      case 'eye':
      case 'eyes': {
        if (eyes.length) {
          if (a.part === 'eyes') {
            p = _v();
            for (const e of eyes) p.add(at(e));
            p.multiplyScalar(1 / eyes.length);
          } else p = eyes.map(at).sort((x, y) => x.distanceTo(cam.position) - y.distanceTo(cam.position))[0];
        } else p = head();
        break;
      }
      case 'hand':
      case 'right hand':
      case 'left hand':
        if (body && body.hands) p = at(body.hands[a.part === 'left hand' ? 0 : 1][1] || body.hands[a.part === 'left hand' ? 0 : 1][0]);
        break;
      case 'chest':
        p = body ? at(body.chest) : null;
        break;
      case 'hips':
        p = body ? at(body.hips) : null;
        break;
      case 'feet':
        p = sub.holder.position.clone();
        p.y = sub.base.y;
        break;
    }
    out.copy(p || focus());
    if (a.offset) out.add(_v().fromArray(a.offset));
    return out;
  }
  function scratchCam() {
    if (!G.pcam) G.pcam = new T3.PerspectiveCamera(30, W / H, 0.1, 400);
    return G.pcam;
  }
  /**
   * Reel.real.project(target, i, t): where a 3D point of scene i's shot lands in the frame at scene time t —
   * { x, y } in frame px (1080 × 1920), depth (metres from the lens), front (in front of the lens), inside (in the frame).
   * The camera and the subjects are posed for exactly that instant (camState and the subjects' own update are pure
   * functions of t): the same numbers whether or not the frame was rendered, in any order. The 2D layer drawn over the
   * shot (a pin's leader line) lands on the picture through this.
   */
  function project(target, i, t) {
    if (!G) throw new Error('Reel.real.project: the realistic style is not running (it projects through its own camera)');
    const S = R.internals.scene(i);
    if (!S) throw new Error(`Reel.real.project: no scene ${JSON.stringify(i)} — scenes count from 0`);
    if (!(typeof t === 'number' && isFinite(t))) t = S.t;
    const w = worldFor(S),
      key = i + '|' + t;
    if (!G.proj || G.proj.key !== key) {
      const c = camState(S, w, t),
        cam = scratchCam();
      aimCam(cam, c);
      cam.updateProjectionMatrix();
      G.proj = { key, c, cam: cam.clone(), pts: new Map() };
      G.posedAt = null;
    }
    const P = G.proj,
      tk = JSON.stringify(target);
    let hit = P.pts.get(tk);
    if (!hit) {
      if (G.posedAt !== key) {
        poseSubjects(S, w, t, P.c, P.cam);
        G.posedAt = key;
      }
      const wp = anchorPoint(w, target, P.cam),
        v = wp.clone().project(P.cam),
        depth = -wp.clone().applyMatrix4(P.cam.matrixWorldInverse).z,
        x = ((v.x + 1) / 2) * W,
        y = ((1 - v.y) / 2) * H;
      hit = { x: +x.toFixed(3), y: +y.toFixed(3), depth: +depth.toFixed(4), front: depth > P.cam.near, inside: depth > P.cam.near && x >= 0 && x <= W && y >= 0 && y <= H, world: [+wp.x.toFixed(4), +wp.y.toFixed(4), +wp.z.toFixed(4)] };
      P.pts.set(tk, hit);
    }
    return Object.assign({}, hit);
  }
  REAL.project = project;

  // The glowing waveform: a ribbon of light in the air of the shot, as tall as the voice is loud.
  const GRAPHIC_KEYS = { waveform: ['type', 'at', 'width', 'height', 'color', 'glow', 'light', 'from', 'to', 'turn', 'audio'] };
  REAL.GRAPHICS = { waveform: { keys: (R.graphics && R.graphics.WAVEFORM) || {} } };
  const COLS = 160;
  const WAVE_FRAG = `uniform vec3 uColor; uniform float uAlpha; varying vec2 vUv;
    void main(){ float d = abs(vUv.y - 0.5) * 2.0;
      float core = exp(-d * d * 60.0), halo = exp(-d * d * 5.0);
      float ends = smoothstep(0.0, 0.06, vUv.x) * smoothstep(1.0, 0.94, vUv.x);
      gl_FragColor = vec4(uColor * (core * 2.6 + halo * 0.45) * uAlpha * ends, 1.0); }`;
  const WAVE_VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
  function buildGraphics(S, w) {
    const list = w.sh.graphics || [];
    w.graphics = list.map((spec, n) => {
      const geo = new T3.BufferGeometry(),
        pos = new Float32Array(COLS * 2 * 3),
        uv = new Float32Array(COLS * 2 * 2),
        idx = [];
      for (let j = 0; j < COLS; j++) {
        const u = j / (COLS - 1);
        uv.set([u, 0, u, 1], j * 4);
        if (j) idx.push(2 * j - 2, 2 * j - 1, 2 * j, 2 * j - 1, 2 * j + 1, 2 * j);
      }
      geo.setAttribute('position', new T3.BufferAttribute(pos, 3));
      geo.setAttribute('uv', new T3.BufferAttribute(uv, 2));
      geo.setIndex(idx);
      const glow = spec.glow == null ? 1.6 : +spec.glow,
        mat0 = new T3.ShaderMaterial({ uniforms: { uColor: { value: new T3.Color(spec.color || '#7fdcff').multiplyScalar(glow) }, uAlpha: { value: 1 } }, vertexShader: WAVE_VERT, fragmentShader: WAVE_FRAG, transparent: true, depthWrite: false, blending: T3.AdditiveBlending, side: T3.DoubleSide }),
        mesh = new T3.Mesh(geo, mat0),
        holder = new T3.Group();
      mesh.frustumCulled = false;
      mesh.userData.cast = false;
      mesh.userData.graphic = true;
      holder.add(mesh);
      // where it hangs: before the lead's chest, beside it, above it, or a point
      const lead = w.subs.find(x => !x.prop) || w.subs[0],
        width = spec.width == null ? 0.6 : +spec.width,
        at = spec.at == null ? 'front' : spec.at;
      if (Array.isArray(at)) holder.position.fromArray(at);
      else if (lead) {
        const b = lead.base,
          h = lead.height;
        if (at === 'beside') holder.position.set(b.x + lead.width * 0.5 + width * 0.55, b.y + h * 0.62, b.z + 0.1);
        else if (at === 'above') holder.position.set(b.x, b.y + h * 1.08, b.z);
        else holder.position.set(b.x, b.y + h * 0.7, b.z + Math.max(0.25, lead.width * 0.45));
      } else holder.position.copy(w.aim);
      holder.rotation.y = ((w.sh.angle + (spec.turn || 0)) * PI) / 180; // square to the lens (its azimuth)
      w.grp.add(holder);
      let from = 0,
        to = Infinity;
      try {
        if (spec.from != null) from = S.at(spec.from);
        if (spec.to != null) to = S.at(spec.to);
      } catch (e) {
        throw new Error(`scene ${S.i + 1} shot.graphics[${n}]: ${e.message.replace(/^scene \d+: /, '')}`);
      }
      return { spec, type: spec.type, mesh, width, height: spec.height == null ? 0.22 : +spec.height, glow, light: spec.light == null ? 1 : +spec.light, color: spec.color || '#7fdcff', from, to, state: { level: 0, amp: 0, alpha: 0 } };
    });
  }
  /**
   * The voice's level at scene time t of scene S, 0…1: the narration's measured level (window.__VOICE__, every 10 ms,
   * averaged over ±20 ms) — without it, an envelope from the words' timings (each word swells and falls).
   */
  function voiceLevel(S, t) {
    const v = window.__VOICE__;
    if (v && v.amp && v.hop) {
      const k = Math.round((S.start + t) / v.hop);
      let a = 0,
        m = 0;
      for (let j = k - 2; j <= k + 2; j++)
        if (j >= 0 && j < v.amp.length) {
          a += v.amp[j];
          m++;
        }
      return m ? clamp((a / m / 99 - 0.06) / 0.62) : 0;
    }
    let L = 0;
    for (const wd of S.words || []) {
      if (t < wd.t0 - 0.05 || t > wd.t1 + 0.08) continue;
      const u = clamp((t - wd.t0 + 0.05) / Math.max(0.1, wd.t1 - wd.t0 + 0.13));
      L = Math.max(L, Math.pow(Math.sin(PI * u), 0.6) * 0.8);
    }
    return L;
  }
  REAL.voiceLevel = (i, t) => voiceLevel(R.internals.scene(i), t);
  /** The waveform at scene time t: every column's height from the level just before it (the middle answers first). */
  function poseGraphic(S, w, g, t) {
    const k = clamp((t - g.from) / 0.45) * (g.to === Infinity ? 1 : 1 - clamp((t - (g.to - 0.45)) / 0.45)),
      half = g.height / 2,
      th = Math.max(0.012, g.height * 0.16), // the ribbon's half thickness: the core is thin, the rest is its glow
      arr = g.mesh.geometry.attributes.position.array,
      F = [3.1, 5.3, 8.7],
      A = [0.55, 0.32, 0.2],
      Wv = [4.6, -6.9, 10.3],
      lv = [];
    for (let q = 0; q < 6; q++) lv.push(voiceLevel(S, t - q * 0.05)); // the last 0.3 s of the voice
    const ys = new Float32Array(COLS);
    let amp = 0;
    for (let j = 0; j < COLS; j++) {
      const u = j / (COLS - 1),
        lag = Math.abs(u - 0.5) * 2 * 5, // the middle hears the voice now, the ends 0.25 s later
        q = Math.min(4, Math.floor(lag)),
        L = lerp(lv[q], lv[q + 1], lag - q),
        env = Math.pow(Math.sin(PI * u), 1.3),
        level = 0.05 + 0.95 * L;
      let y = 0;
      for (let f = 0; f < 3; f++) y += A[f] * Math.sin(2 * PI * F[f] * u - Wv[f] * t + f * 1.7);
      ys[j] = y * env * level * half * k;
      amp = Math.max(amp, Math.abs(ys[j]));
    }
    for (let j = 0; j < COLS; j++) {
      const x = (j / (COLS - 1) - 0.5) * g.width,
        dx = g.width / (COLS - 1),
        dy = (ys[Math.min(COLS - 1, j + 1)] - ys[Math.max(0, j - 1)]) / (j > 0 && j < COLS - 1 ? 2 : 1),
        n = Math.hypot(dx, dy) || 1,
        nx = (-dy / n) * th,
        ny = (dx / n) * th;
      arr.set([x - nx, ys[j] - ny, 0, x + nx, ys[j] + ny, 0], j * 6);
    }
    g.mesh.geometry.attributes.position.needsUpdate = true;
    g.mesh.material.uniforms.uAlpha.value = k;
    g.mesh.visible = k > 0;
    g.state = { level: +lv[0].toFixed(4), amp: +(amp / half).toFixed(4), alpha: +k.toFixed(4) };
  }

  // ── renderer + post chain ────────────────────────────────────────────────
  // prettier-ignore
  const TIERS = {
    ultra:   { scale: 1,    sub: 4, taps: 44, vsteps: 26, out: 1, shells: 24 },
    full:    { scale: 0.8,  sub: 3, taps: 40, vsteps: 24, out: 1, shells: 16 },
    draft:   { scale: 0.6,  sub: 2, taps: 30, vsteps: 18, shells: 10 },
    preview: { scale: 0.5,  sub: 1, taps: 24, vsteps: 14, shells: 8 },
  };
  const JITTER = { 1: [[0, 0]], 2: [[-0.25, -0.25], [0.25, 0.25]], 3: [[-0.33, -0.19], [0.33, -0.14], [0, 0.33]], 4: [[-0.375, -0.125], [0.125, -0.375], [0.375, 0.125], [-0.125, 0.375]] }; // prettier-ignore
  async function init() {
    T3 = window.THREE;
    if (!T3) throw new Error('realistic style needs THREE (build.py inlines vendor/three.min.js)');
    const canvas = makeCanvas(W, H, true),
      renderer = new T3.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
    renderer.setPixelRatio(1);
    renderer.toneMapping = T3.NoToneMapping; // tone mapping, grade and colour space are the last pass of the post chain
    renderer.outputColorSpace = T3.LinearSRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T3.PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;
    const gl = renderer.getContext(),
      dbg = gl.getExtension('WEBGL_debug_renderer_info'),
      gpuName = String(dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)),
      asked = (/[?#&]stage3d=(ultra|full|draft|preview)\b/.exec(window.location.search + window.location.hash) || [])[1],
      tier = asked || (/swiftshader|llvmpipe|softpipe|software/i.test(gpuName) ? 'draft' : 'full');
    Object.assign(R.styles.realistic, { tier, renderer: gpuName }); // record.py and sheet.py report these
    const scene = new T3.Scene(),
      camera = new T3.PerspectiveCamera(30, W / H, 0.1, 400),
      U = v => ({ value: v });
    scene.fog = new T3.FogExp2('#000000', 0.01);
    const sky = new T3.Mesh(new T3.SphereGeometry(300, 32, 16), skyMaterial());
    sky.renderOrder = -10;
    sky.frustumCulled = false;
    scene.add(sky);
    const hemi = new T3.HemisphereLight('#ffffff', '#888888', 1),
      key = new T3.DirectionalLight('#ffffff', 3),
      rim = new T3.DirectionalLight('#ffffff', 1),
      fill = new T3.DirectionalLight('#ffffff', 0); // the portrait fill: only a shot with a person in the lead turns it on
    fill.visible = false;
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.025;
    const point = new T3.PointLight('#ffffff', 0, 0, 2); // one practical light per shot (a glowing subject); dark when there is none
    scene.add(hemi, key, key.target, rim, rim.target, fill, fill.target, point);
    const tri = new T3.BufferGeometry();
    tri.setAttribute('position', new T3.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    tri.setAttribute('uv', new T3.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
    const quad = new T3.Mesh(tri),
      qs = new T3.Scene(),
      Q = TIERS[tier],
      sm = (frag, u, extra) => new T3.ShaderMaterial(Object.assign({ uniforms: u, vertexShader: VERT, fragmentShader: frag, depthTest: false, depthWrite: false }, extra));
    quad.frustumCulled = false;
    qs.add(quad);
    G = {
      canvas, renderer, scene, camera, sky, hemi, key, rim, fill, quad, qs, tier, Q, w: 0, h: 0,
      qc: new T3.OrthographicCamera(-1, 1, 1, -1, 0, 1),
      pmrem: new T3.PMREMGenerator(renderer),
      mats: new Map(), envs: {}, worlds: [], shots: [],
      uKeyDir: U(new T3.Vector3(0, 1, 0)), uKeyCol: U(new T3.Color()), uLightVP: U(new T3.Matrix4()), uTime: U(0), uAmbSky: U(new T3.Color()), uAmbGnd: U(new T3.Color()),
      uPointPos: U(new T3.Vector3()), uPointCol: U(new T3.Color(0, 0, 0)), uFogCol: U(new T3.Color()), uFogDen: U(0.01), point, uNoise: U(noiseTexture()),
      lightCam: new T3.OrthographicCamera(-9, 9, 9, -9, 0.5, 60),
      lightRT: new T3.WebGLRenderTarget(768, 768, { depthBuffer: true, depthTexture: new T3.DepthTexture(768, 768) }),
      depthOnly: new T3.MeshBasicMaterial({ colorWrite: false }),
      mAcc: sm(FRAG.acc, { tColor: U(null), uW: U(1) }, { blending: T3.CustomBlending, blendSrc: T3.OneFactor, blendDst: T3.OneFactor, blendEquation: T3.AddEquation, blendSrcAlpha: T3.OneFactor, blendDstAlpha: T3.OneFactor, transparent: true }),
      mVol: sm(`#define VSTEPS ${Q.vsteps}\n` + FRAG.vol, { tDepth: U(null), tLight: U(null), uInvVP: U(new T3.Matrix4()), uLightVP: U(new T3.Matrix4()), uCam: U(new T3.Vector3()), uSunDir: U(new T3.Vector3()), uSunCol: U(new T3.Color()), uAmb: U(new T3.Color()), uGlowPos: U(new T3.Vector3()), uGlowCol: U(new T3.Color(0, 0, 0)), uDensity: U(0.02), uFalloff: U(0.25), uG: U(0.6), uMaxDist: U(45), uSeed: U(0) }),
      mBlur: sm(FRAG.blur4, { tColor: U(null), uDir: U(new T3.Vector2()) }),
      mPre: sm(FRAG.pre, { tColor: U(null), tDepth: U(null), uTexel: U(new T3.Vector2()), uNear: U(0.1), uFar: U(400), uFocus: U(5), uK: U(1), uMaxCoc: U(20) }),
      mDof: sm(`#define DTAPS ${Q.taps}\n` + FRAG.dof, { tPre: U(null), uTexel: U(new T3.Vector2()), uMaxCoc: U(20), uBokeh: U(0.6) }),
      mBright: sm(FRAG.bright, { tColor: U(null), uTexel: U(new T3.Vector2()), uThreshold: U(1.1) }),
      // the ground (stage 7): the contact map seen from under the floor, the mirror seen from the reflected camera
      uContactT: U(null), uContactW: U(null), uContactVP: U(new T3.Matrix4()), uContactK: U(0), uMirrorT: U(null), uMirrorVP: U(new T3.Matrix4()), uMirrorOn: U(0),
      contactCam: new T3.OrthographicCamera(-1, 1, 1, -1, 0, 1),
      contactRT: new T3.WebGLRenderTarget(256, 256, { type: T3.HalfFloatType, minFilter: T3.LinearFilter, magFilter: T3.LinearFilter, depthBuffer: true }),
      contactA: new T3.WebGLRenderTarget(256, 256, { type: T3.HalfFloatType, minFilter: T3.LinearFilter, magFilter: T3.LinearFilter, depthBuffer: false }),
      contactB: new T3.WebGLRenderTarget(256, 256, { type: T3.HalfFloatType, minFilter: T3.LinearFilter, magFilter: T3.LinearFilter, depthBuffer: false }),
      contactW: new T3.WebGLRenderTarget(256, 256, { type: T3.HalfFloatType, minFilter: T3.LinearFilter, magFilter: T3.LinearFilter, depthBuffer: false }),
      contactMat: new T3.MeshDepthMaterial(),
      mirrorCam: new T3.PerspectiveCamera(30, W / H, 0.1, 400),
      mirrorClip: [new T3.Plane(new T3.Vector3(0, 1, 0), -0.002)], // the mirror pass keeps what is above the floor
      mFinal: sm(FRAG.final, { tColor: U(null), tDof: U(null), tVol: U(null), tB1: U(null), tB2: U(null), tB3: U(null), uBloom: U(0.6), uHalation: U(0.25), uVignette: U(0.5), uGrain: U(0.024), uIso: U(0), uSeed: U(0), uFringe: U(0.006), uExposure: U(1), uContrast: U(1), uSat: U(1), uContrast0: U(1), uSat0: U(1), uProtect: U(0.65), uAspect: U(W / H), uWB: U(new T3.Vector3(1, 1, 1)), uShadow: U(new T3.Color()), uHigh: U(new T3.Color()), uWB0: U(new T3.Vector3(1, 1, 1)), uShadow0: U(new T3.Color()), uHigh0: U(new T3.Color()) }),
    }; // prettier-ignore
    resize(W, H);
    if (REAL.gltf && REAL.gltf.pending()) await REAL.gltf.preload(T3); // model files (styles/_gltf.js): parsed before the first frame
    if (REAL.skin && REAL.skin.pending && REAL.skin.pending()) await REAL.skin.preload(T3); // the scan-baked skin maps (styles/_skin.js)
  }
  /** A 48³ tiling noise volume (half float, trilinear). .r: octaves of 4, 8 and 16 cycles; .g: 12 and 24 cycles. */
  function noiseTexture() {
    const n = 48,
      data = new Uint16Array(n * n * n * 2),
      lat = (cells, seed) => {
        // tiling value noise on a `cells`³ lattice
        const v = new Float32Array(cells * cells * cells),
          r = rng(seed);
        for (let i = 0; i < v.length; i++) v[i] = r();
        const s3 = f => f * f * (3 - 2 * f);
        return (x, y, z) => {
          const fx = x * cells, fy = y * cells, fz = z * cells, x0 = Math.floor(fx) % cells, y0 = Math.floor(fy) % cells, z0 = Math.floor(fz) % cells,
            x1 = (x0 + 1) % cells, y1 = (y0 + 1) % cells, z1 = (z0 + 1) % cells, u = s3(fx - Math.floor(fx)), w = s3(fy - Math.floor(fy)), q = s3(fz - Math.floor(fz)),
            at = (a, b, c) => v[(c * cells + b) * cells + a]; // prettier-ignore
          return lerp(lerp(lerp(at(x0, y0, z0), at(x1, y0, z0), u), lerp(at(x0, y1, z0), at(x1, y1, z0), u), w), lerp(lerp(at(x0, y0, z1), at(x1, y0, z1), u), lerp(at(x0, y1, z1), at(x1, y1, z1), u), w), q);
        };
      },
      a = lat(4, 11), b = lat(8, 12), c = lat(16, 13), d = lat(12, 14), e = lat(24, 15); // prettier-ignore
    let i = 0;
    for (let z = 0; z < n; z++)
      for (let y = 0; y < n; y++)
        for (let x = 0; x < n; x++) {
          const X = x / n, Y = y / n, Z = z / n; // prettier-ignore
          data[i++] = T3.DataUtils.toHalfFloat((a(X, Y, Z) * 0.5 + b(X, Y, Z) * 0.3 + c(X, Y, Z) * 0.2));
          data[i++] = T3.DataUtils.toHalfFloat(d(X, Y, Z) * 0.6 + e(X, Y, Z) * 0.4);
        }
    const t = new T3.Data3DTexture(data, n, n, n);
    t.format = T3.RGFormat;
    t.type = T3.HalfFloatType;
    t.minFilter = t.magFilter = T3.LinearFilter;
    t.wrapS = t.wrapT = t.wrapR = T3.RepeatWrapping;
    t.needsUpdate = true;
    return t;
  }
  function resize(w, h) {
    if (!G) return;
    const k = G.Q.scale,
      ow = w,
      oh = h;
    w = Math.max(2, Math.round(w * k));
    h = Math.max(2, Math.round(h * k));
    if (G.w === w && G.h === h) return;
    G.w = w;
    G.h = h;
    // The scene is shaded at the tier's resolution; in the recording tiers the last pass (lens, grade, grain) runs at
    // the output size, so the grain and the vignette are as fine as the frame.
    G.renderer.setSize(G.Q.out ? ow : w, G.Q.out ? oh : h, false);
    const names = ['main', 'acc', 'pre', 'dof', 'vol', 'volB', 'b1', 'b1b', 'b2', 'b2b', 'b3', 'b3b', 'mirror', 'mirrorB'];
    for (const n of names) if (G[n]) G[n].dispose();
    const rt = (rw, rh, o) => new T3.WebGLRenderTarget(rw, rh, Object.assign({ type: T3.HalfFloatType, minFilter: T3.LinearFilter, magFilter: T3.LinearFilter, depthBuffer: false }, o)),
      q = d => [Math.max(2, Math.round(w / d)), Math.max(2, Math.round(h / d))];
    G.main = rt(w, h, { depthBuffer: true, depthTexture: new T3.DepthTexture(w, h) });
    G.acc = rt(w, h);
    G.pre = rt(...q(2));
    G.dof = rt(...q(2));
    G.vol = rt(...q(4));
    G.volB = rt(...q(4));
    G.mirror = rt(...q(2), { depthBuffer: true });
    G.mirrorB = rt(...q(2));
    for (const [n, d] of [['b1', 4], ['b2', 8], ['b3', 16]]) {
      G[n] = rt(...q(d));
      G[n + 'b'] = rt(...q(d));
    } // prettier-ignore
  }
  function pass(material, target) {
    G.quad.material = material;
    G.renderer.setRenderTarget(target);
    G.renderer.render(G.qs, G.qc);
  }

  /** A subject's place at t: its turn (and spin), a float's bob, and a walker's point of the floor and heading (stage 16). */
  function place16(s, t, w) {
    const sp = s.spec;
    s.holder.rotation.y = s.turn + ((sp.spin || 0) * t * PI) / 180;
    s.holder.position.y = s.base.y + (s.def.floating || w.floating ? Math.sin(t * 0.7 + s.base.x) * 0.035 * s.height : 0);
    if (s.walk) {
      const W = REAL.cast.walkAt(s.walk, t);
      s.holder.position.x = W.pos[0];
      s.holder.position.z = W.pos[1];
      s.holder.rotation.y = W.heading;
    }
  }
  /** Put the world of scene S into its state at scene time t (camera, subjects, particles). */
  function pose(S, w, t, tf) {
    const c = camState(S, w, t, tf),
      cam = G.camera;
    G.camTurned = aimCam(cam, c);
    G.sky.position.copy(cam.position);
    poseSubjects(S, w, t, c, cam);
    G.posedAt = null; // the subjects are posed for a render: Reel.real.project poses them again for its own instant
    if (w.grooms && w.grooms.length) swing(S, w, t, c);
    if (w.sh.set.animate) w.sh.set.animate(w.grp, t);
    if (w.vapour && w.vapour.length) updateVapour(w, t);
    return c;
  }
  /** Point a camera the way camState says: the lens, the position, the aim, the operator's pan, tilt and roll. → turned? */
  function aimCam(cam, c) {
    cam.fov = c.fov;
    cam.position.copy(c.pos);
    cam.lookAt(c.aim);
    const turned = !!(c.op.pan || c.op.tilt || c.op.roll);
    if (turned) {
      cam.rotateY(c.op.pan);
      cam.rotateX(c.op.tilt);
      cam.rotateZ(c.op.roll);
    }
    cam.updateMatrixWorld();
    return turned;
  }
  /** The subjects (and the shot's graphics, stage 18) in their state at scene time t, seen from `cam`. */
  function poseSubjects(S, w, t, c, cam) {
    for (const s of w.subs) {
      place16(s, t, w);
      if (s.made.update) s.made.update(t, { S, cam, aim: c.aim, R, key: w.keyDir, catch: w.catchSrc, heads: w.heads });
    }
    if (w.graphics && w.graphics.length) for (const g of w.graphics) poseGraphic(S, w, g, t);
  }
  /**
   * Secondary motion of the grooms: each groom's tip point is followed back over the last ~1.2 s of its subject's own
   * motion (update(t − τ) is a pure function of time, so the past is recomputed, never remembered) and fed through
   * four damped springs (Reel.real.hair.swing). The subjects are left posed at t.
   */
  const _m4 = () => new T3.Matrix4();
  function swing(S, w, t, c) {
    const subs = [...new Set(w.grooms.map(g => g.sub))];
    for (const sub of subs) {
      const gs = w.grooms.filter(g => g.sub === sub),
        inv = gs.map(g => (g.mesh.updateWorldMatrix(true, false), _m4().copy(g.mesh.matrixWorld).invert())),
        at = gs.map(g => _v().fromArray(g.mesh.userData.groom.swingAt)),
        past = gs.map(() => [[0, 0, 0]]),
        tau = [];
      for (let k = 1; k <= REAL.hair.SWING.steps; k++) tau.push((k / REAL.hair.SWING.steps) * REAL.hair.SWING.span);
      for (const tk of tau) {
        if (sub.made.update) sub.made.update(t - tk);
        gs.forEach((g, i) => {
          g.mesh.updateWorldMatrix(true, false);
          const p = at[i].clone().applyMatrix4(g.mesh.matrixWorld).applyMatrix4(inv[i]).sub(at[i]);
          past[i].push([p.x, p.y, p.z]);
        });
      }
      if (sub.made.update) sub.made.update(t, { S, cam: G.camera, aim: c.aim, R, key: w.keyDir, catch: w.catchSrc, heads: w.heads });
      gs.forEach((g, i) => {
        const sw = REAL.hair.swing(tk => past[i][Math.round((tk / REAL.hair.SWING.span) * REAL.hair.SWING.steps)], g.mesh.userData.groom.gain),
          u = g.mesh.material.uniforms.uSwing.value,
          lim = g.mesh.userData.groom.spec.length * 0.5;
        sw.forEach((v, k) => u[k].set(clamp(v[0], -lim, lim), clamp(v[1], -lim, lim), clamp(v[2], -lim, lim)));
      });
    }
  }
  const px = new Uint8Array(4);
  let last = 0;
  /** Profiling (Reel.real.prof = {}): finish the queued GL work and book the time since the last mark under `name`. */
  /** QA measures directed motion with the texture held still (Reel.texture.force): the film grain is this style's texture. */
  function stillGrain() {
    const f = R.texture && R.texture.forced;
    return f === 'static' || f === 'off';
  }
  function mark(name) {
    if (!REAL.prof) return;
    const gl = G.renderer.getContext();
    G.renderer.setRenderTarget(null);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const now = performance.now();
    if (name) REAL.prof[name] = (REAL.prof[name] || 0) + now - last;
    last = now;
  }
  /** A separable blur of one target into another (through tmp), `spread` texels a tap. */
  function blurRT(src, tmp, dst, spread = 1) {
    const bu = G.mBlur.uniforms;
    bu.tColor.value = src.texture;
    bu.uDir.value.set(spread / tmp.width, 0);
    pass(G.mBlur, tmp);
    bu.tColor.value = tmp.texture;
    bu.uDir.value.set(0, spread / dst.height);
    pass(G.mBlur, dst);
  }
  /**
   * The contact pass: the subjects that stand on the ground, seen from just under the floor looking up through an
   * orthographic lens over their footprint, drawn with a depth material — each texel holds how close the nearest surface
   * above it is to the floor (1 at the floor … 0 at `far`, 60 % of the tallest subject's height). Blurred twice: a
   * tight map for the soles (≈ 2 cm) and a wide one for the body (≈ 15 cm). The floors' ground patch darkens by it.
   */
  function contactPass(w, L) {
    G.uContactK.value = 0;
    const gs = w.subs.filter(x => x.grounded);
    if (!gs.length) return;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, top = 0; // prettier-ignore
    for (const x of gs) {
      const p = x.holder.position,
        r = x.width * 0.75 + 0.25;
      x0 = Math.min(x0, p.x - r);
      x1 = Math.max(x1, p.x + r);
      z0 = Math.min(z0, p.z - r);
      z1 = Math.max(z1, p.z + r);
      top = Math.max(top, x.height);
    }
    const cc = G.contactCam,
      half = Math.max(x1 - x0, z1 - z0) / 2,
      cx = (x0 + x1) / 2,
      cz = (z0 + z1) / 2,
      rn = G.renderer;
    Object.assign(cc, { left: -half, right: half, top: half, bottom: -half, near: 0, far: clamp(top * 0.6, 0.3, 1.0) });
    cc.position.set(cx, -0.01, cz);
    cc.up.set(0, 0, -1);
    cc.lookAt(cx, 1, cz);
    cc.updateProjectionMatrix();
    cc.updateMatrixWorld();
    cc.layers.set(1);
    G.scene.overrideMaterial = G.contactMat;
    rn.setRenderTarget(G.contactRT);
    rn.setClearColor(0x000000, 0);
    rn.clear();
    rn.render(G.scene, cc);
    G.scene.overrideMaterial = null;
    // the blurs in metres, whatever the footprint: ≈ 2 cm at the soles, ≈ 15 cm under the body (a tap reaches ≈ 3.2 texels)
    const texel = (2 * half) / G.contactRT.width,
      spread = m => Math.max(0.5, m / (3.2 * texel));
    blurRT(G.contactRT, G.contactB, G.contactA, spread(0.02));
    blurRT(G.contactA, G.contactB, G.contactW, spread(0.1));
    blurRT(G.contactW, G.contactB, G.contactW, spread(0.1));
    G.uContactVP.value.multiplyMatrices(cc.projectionMatrix, cc.matrixWorldInverse);
    G.uContactT.value = G.contactA.texture;
    G.uContactW.value = G.contactW.texture;
    // occlusion shows most under soft light (the sky and the softboxes are what it blocks); a hard sun has its own shadow
    G.uContactK.value = clamp(0.5 + 0.2 * L.amb + (L.softbox ? 0.15 : 0), 0.55, 0.85);
  }
  /**
   * The mirror pass: the world drawn from the camera reflected in the floor plane (y = 0), at half the shading
   * resolution, the floors hidden and everything under them clipped, on a transparent clear — so the floor blends in only
   * what stands above it. Lightly blurred: no floor is a perfect mirror.
   */
  function mirrorPass(w, sh, cam, aim, t) {
    G.uMirrorOn.value = 0;
    if (!(w.mirrorAmt > 0) || sh.reflections === false || sh.reflections === 0) return;
    const mc = G.mirrorCam,
      rn = G.renderer;
    Object.assign(mc, { fov: cam.fov, aspect: cam.aspect, near: cam.near, far: cam.far });
    mc.position.set(cam.position.x, -cam.position.y, cam.position.z);
    if (G.camTurned) {
      // the operator turned the lens (pan, tilt, roll): mirror its own forward and up, so the reflection rolls with it
      const f = _v().set(0, 0, -1).applyQuaternion(cam.quaternion),
        u = _v().set(0, 1, 0).applyQuaternion(cam.quaternion);
      mc.up.set(u.x, -u.y, u.z);
      mc.lookAt(mc.position.x + f.x, mc.position.y - f.y, mc.position.z + f.z);
    } else {
      mc.up.set(0, -1, 0);
      mc.lookAt(aim.x, -aim.y, aim.z);
    }
    mc.updateProjectionMatrix();
    mc.updateMatrixWorld();
    // this frame's time and lights, seen from the mirror camera (the shutter loop sets them again for the lens)
    G.uTime.value = t;
    G.uKeyDir.value.copy(w.keyDir).transformDirection(mc.matrixWorldInverse);
    G.uPointPos.value.copy(G.point.position).applyMatrix4(mc.matrixWorldInverse);
    for (const f of w.floors) f.visible = false;
    for (const o of w.parts) o.visible = false;
    G.sky.visible = false;
    rn.clippingPlanes = G.mirrorClip;
    rn.setRenderTarget(G.mirror);
    rn.setClearColor(0x000000, 0);
    rn.clear();
    rn.render(G.scene, mc);
    rn.clippingPlanes = [];
    for (const f of w.floors) f.visible = true;
    for (const o of w.parts) o.visible = true;
    G.sky.visible = true;
    blurRT(G.mirror, G.mirrorB, G.mirror, 1);
    blurRT(G.mirror, G.mirrorB, G.mirror, 1.6);
    G.uMirrorVP.value.multiplyMatrices(mc.projectionMatrix, mc.matrixWorldInverse);
    G.uMirrorT.value = G.mirror.texture;
    G.uMirrorOn.value = typeof sh.reflections === 'number' ? clamp(sh.reflections, 0, 2) : 1;
  }
  const AERIAL = 0.1; // the most haze (optical depth) between the lens and the subject it frames
  /** Render scene S at scene time t through the whole chain, onto G.canvas. */
  /**
   * The light of shot sh at t: its rig, or — under a light track (stage 17) — the two rigs it is between, blended, with the
   * look and a written grade on top (L) and without the look (L0: what skin keeps). The image-based light is the blend's
   * at the nearest eighth (Lenv, named envName), so a sunset needs at most nine environment maps.
   */
  function lightAt(sh, t) {
    if (!sh.lightTrack) return { L: sh.L, L0: sh.L0, from: sh.lightName, to: sh.lightName, k: 0, Lenv: sh.L, envName: sh.lightName };
    const WD = REAL.world,
      r = WD.rigAt(sh.lightTrack, t),
      A = REAL.lights[r.from],
      B = REAL.lights[r.to],
      base = WD.mixRig(A, B, r.k),
      q = Math.round(r.k * 8) / 8;
    return {
      L: Object.assign({}, base, REAL.looks[sh.lookName], sh.grade),
      L0: Object.assign({}, base, sh.grade),
      from: r.from,
      to: r.to,
      k: r.k,
      Lenv: q <= 0 ? A : q >= 1 ? B : WD.mixRig(A, B, q),
      envName: q <= 0 ? r.from : q >= 1 ? r.to : `${r.from}>${r.to}@${q}`,
    };
  }
  /** How far the set's lamps are on at t (1: as the set built them): a switch's level, or a light track's darkness. */
  function lampLevel(w, sh, lit, t) {
    const p = w.practical;
    if (!p || !p.glow) return 1;
    if (sh.practical) return REAL.world.switchAt(sh.practical, t, w.seedW + 7);
    const KL = REAL.setKit.lampOn;
    return lerp(KL(lit.from), KL(lit.to), lit.k);
  }
  function renderShot(S, t) {
    const w = worldFor(S),
      sh = w.sh,
      lit = lightAt(sh, t),
      L = lit.L,
      rn = G.renderer,
      cam = G.camera,
      Q = G.Q;
    for (const o of G.worlds) if (o) o.grp.visible = o === w;
    // light rig
    const sd = sunDir(L);
    setSky(G.sky.material, L, true);
    const env = envFor(lit.envName, lit.Lenv);
    for (const m of w.envMats) {
      m.envMap = env;
      m.envMapIntensity = sbx(L, 0.9, 0.55 * L.amb);
    }
    G.scene.fog.color.set(L.hor).multiplyScalar(sbx(L, 0.6, 0.85));
    G.scene.fog.density = sh.set.fog * (0.25 + 0.6 * (sh.haze == null ? L.haze : sh.haze));
    G.hemi.color.set(L.zen).lerp(new T3.Color(L.hor), 0.35);
    G.hemi.groundColor.set(L.gnd);
    G.hemi.intensity = L.amb * sbx(L, 0.35, 0.9);
    // the weather (stage 17): each cloud's density, the ground's wetness (its mirror, roughness and clear coat)
    w.weatherNow = sh.weather ? REAL.world.weatherAt(sh.weather, t) : null;
    for (const p of w.weatherParts) p.cloud.material.uniforms.uDensity.value = clamp((w.weatherNow[p.kind] || 0) / p.most);
    if (w.wets) {
      const k = w.weatherNow ? w.weatherNow.wet : 0;
      for (const x of w.wets) {
        x.mat.roughness = lerp(x.dry.roughness, x.wet.roughness, k);
        x.mat.clearcoat = Math.max(0.001, lerp(x.dry.clearcoat, x.wet.clearcoat, k)); // never 0: that would recompile it
        if (x.mat.userData.u && x.mat.userData.u.uMirrorAmt) x.mat.userData.u.uMirrorAmt.value = lerp(x.dry.mirror, x.wet.mirror, k);
      }
      w.mirrorAmt = Math.max(...w.floors.map(f => (f.material.userData.u && f.material.userData.u.uMirrorAmt ? f.material.userData.u.uMirrorAmt.value : 0)));
    }
    w.keyDir = sd;
    const c0 = pose(S, w, t),
      aim = c0.aim,
      reach = Math.max(6, w.height * 3.2);
    contactPass(w, L);
    G.key.color.set(L.key);
    G.key.intensity = L.keyI;
    G.key.position.copy(aim).addScaledVector(sd, 30);
    G.key.target.position.copy(aim);
    G.key.shadow.radius = sbx(L, 9, lerp(7, 3, clamp(L.sun[1] / 60)));
    Object.assign(G.key.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 70 });
    G.key.shadow.camera.updateProjectionMatrix();
    G.rim.color.set(+L.softbox >= 1 ? '#cfe0ff' : !L.softbox ? L.hor : REAL.world.mixHex(L.hor, '#cfe0ff', +L.softbox));
    G.rim.intensity = L.rim * 1.6;
    G.rim.position.copy(aim).add(_v().set(-sd.x * 8, 5, -Math.abs(sd.z) * 8 - 6));
    G.rim.target.position.copy(aim);
    // the portrait fill: from the camera's side away from the key, a little above the eyes, no shadow — a rig's `fill`,
    // or for a person in the lead under a studio rig PERSON_FILL; never in a shot without a person
    const fillShare = w.person ? (L.fill != null ? L.fill : PERSON_FILL[sh.lightName] || 0) : L.fill || 0;
    G.fill.visible = fillShare > 0;
    if (fillShare > 0) {
      const fwd = _v().subVectors(aim, c0.pos).normalize(),
        right = _v().crossVectors(fwd, _v().set(0, 1, 0)).normalize(),
        side = Math.sign(sd.dot(right)) || 1;
      G.fill.color.set(L.key).lerp(new T3.Color(L.hor), 0.25);
      G.fill.intensity = L.keyI * fillShare;
      G.fill.position.copy(aim).addScaledVector(fwd, -10).addScaledVector(right, -side * 6).add(_v().set(0, 1.5, 0));
      G.fill.target.position.copy(aim);
    }
    // the practical: the first subject that gives light (a star, an orb)
    const lamp = w.subs.find(x => x.made.light);
    if (lamp) {
      const l = lamp.made.light;
      G.point.color.set(l.color);
      G.point.intensity = l.intensity * (l.flicker ? 1 + noise.wob(t, 77, 3) * l.flicker : 1);
      G.point.position.copy(lamp.holder.position).add(_v().fromArray(l.at || [0, 0, 0]).multiplyScalar(lamp.holder.scale.x));
    } else if (w.practical && w.practical.intensity > 0) {
      // a lamp of the set (styles/_sets.js): a floor lamp, a street light — switched on a word or turned up with the night
      // (stage 17: its glowing shade or head follows the same level)
      const lv = lampLevel(w, sh, lit, t),
        p = w.practical,
        gate = p.gate && !sh.practical ? clamp((lv - p.gate + 0.1) / 0.15) : 1;
      if (p.glow) for (const gl of p.glow) gl.mat.emissiveIntensity = lerp(gl.off, gl.on, lv);
      G.point.color.set(p.color);
      G.point.intensity = p.intensity * (p.glow ? lv * gate : 1);
      G.point.position.fromArray(p.at);
      w.lampNow = p.glow ? +lv.toFixed(4) : null;
    } else if (w.graphics && w.graphics.length && w.graphics[0].light > 0) {
      // a glowing waveform (stage 18): its light in the haze and a little on what is near, as bright as the voice is loud
      const g = w.graphics[0];
      G.point.color.set(g.color);
      G.point.intensity = g.light * g.glow * 0.5 * g.state.alpha * (0.3 + 0.7 * g.state.level);
      g.mesh.parent.updateWorldMatrix(true, false);
      G.point.position.copy(g.mesh.parent.localToWorld(_v().set(0, 0, 0)));
    } else G.point.intensity = 0;
    // a screen lighting the lead's face from below (stage 17): a small cool point light, only in a world that has one (a
    // light more in the scene is another shader for every material: the others never see it)
    w.screenNow = null;
    if (sh.screen) {
      if (!G.screen) {
        G.screen = new T3.PointLight('#ffffff', 0, 0, 2);
        G.scene.add(G.screen);
      }
      const sp = sh.screen,
        lv = REAL.world.screenAt(sp, t, w.seedW + 11),
        lead = w.subs.find(x => !x.prop) || w.subs[0];
      let at = null;
      if (Array.isArray(sp.at)) at = _v().fromArray(sp.at);
      else if (lead) {
        const v = { sub: lead, eyes: [], animal: false };
        lead.holder.traverse(x => x.userData && x.userData.eyeR && v.eyes.push(x));
        const m = mouthOf(v);
        at = m.p.addScaledVector(m.f, 0.24 * (m.span / 0.23)).add(_v().set(0, -0.2 * (m.span / 0.23), 0)); // a phone held at the chest, the screen toward the face
      }
      G.screen.visible = !!at && lv > 0;
      if (at) G.screen.position.copy(at);
      G.screen.color.set(sp.color);
      G.screen.intensity = 0.32 * sp.intensity * lv;
      w.screenNow = { level: +lv.toFixed(4), at: at ? [+at.x.toFixed(3), +at.y.toFixed(3), +at.z.toFixed(3)] : null };
    } else if (G.screen) G.screen.visible = false;
    G.uPointCol.value.copy(G.point.color).multiplyScalar(G.point.intensity);
    G.uAmbSky.value.copy(G.hemi.color).multiplyScalar(G.hemi.intensity * 0.32);
    G.uAmbGnd.value.copy(G.hemi.groundColor).multiplyScalar(G.hemi.intensity * 0.32);
    G.uFogCol.value.copy(G.scene.fog.color);
    G.uFogDen.value = G.scene.fog.density;
    G.sky.material.uniforms.uTime.value = t;
    G.uKeyCol.value.set(L.key).multiplyScalar(L.keyI);
    // the key light's own depth map, for the haze and the dust
    const lc = G.lightCam;
    Object.assign(lc, { left: -reach * 1.6, right: reach * 1.6, top: reach * 1.6, bottom: -reach * 1.6 });
    lc.position.copy(aim).addScaledVector(sd, 30);
    lc.lookAt(aim);
    lc.updateProjectionMatrix();
    lc.updateMatrixWorld();
    G.uLightVP.value.multiplyMatrices(lc.projectionMatrix, lc.matrixWorldInverse);
    G.sky.visible = false;
    for (const o of w.soft) o.visible = !!w.gobo && o.parent === w.gobo; // three tests visible === false: it must be a boolean
    if (w.fg) w.fg.visible = false; // the foreground layer is beside the lens: it casts nothing into the haze
    mark();
    G.scene.overrideMaterial = G.depthOnly;
    rn.shadowMap.needsUpdate = true; // the shadow map is drawn with this pass: the only one in which the gobo is visible
    rn.setRenderTarget(G.lightRT);
    rn.clear();
    rn.render(G.scene, lc);
    G.scene.overrideMaterial = null;
    G.sky.visible = true;
    for (const o of w.soft) o.visible = true;
    if (w.fg) w.fg.visible = true;
    mark('lightDepth');
    // lens
    const focus = focusAt(w, c0, t),
      f = c0.lens, // the lens this frame (a punch-in is a longer one)
      cocMm = (f * f) / (sh.fstop * Math.max(1, focus * 1000 - f)), // blur circle on the sensor for a point at infinity
      cocPx = (cocMm / 36) * G.h, // …in pixels of the frame
      maxCoc = 22 * (G.h / H); // radius, in half-resolution pixels
    const fogCol = new T3.Color(L.hor).multiplyScalar(0.5 * L.amb),
      partCol = { lit: new T3.Color(L.key).multiplyScalar(0.55).add(new T3.Color(L.hor).multiplyScalar(0.5)), key: new T3.Color(L.key).multiplyScalar(1.4), warm: new T3.Color('#ffd9a0').lerp(new T3.Color(L.key), 0.5).multiplyScalar(1.6), fog: new T3.Color(L.hor).lerp(new T3.Color('#ffffff'), 0.3) };
    for (const p of w.parts) {
      const u = p.material.uniforms,
        col = p.userData.def.color;
      u.uColor.value.copy(partCol[col] || new T3.Color(col));
      u.uOrigin.value.set(aim.x, p.userData.def.box[1] / 2 - 0.3, aim.z + c0.dist * 0.35);
      if (p.isLineSegments) continue;
      u.uPx.value = G.h / (2 * Math.tan((c0.fov * PI) / 360));
      u.uFocus.value = focus;
      u.uCocK.value = cocPx * 0.5;
      u.uMaxCoc.value = maxCoc * 2;
      u.tLight.value = G.lightRT.depthTexture;
      u.uColor.value.copy(partCol[col] || new T3.Color(col));
      u.uOrigin.value.set(aim.x, p.userData.def.box[1] / 2 - 0.3, aim.z + c0.dist * 0.35);
    }
    // breath vapour: lit by the sky and the key, thinned by the lens like the particles
    if (w.vapour.length) {
      const vc = new T3.Color(L.hor).lerp(new T3.Color('#ffffff'), 0.45).multiplyScalar(0.35 + 0.25 * L.amb).add(new T3.Color(L.key).multiplyScalar(0.08 * L.keyI));
      for (const v of w.vapour) {
        const u = v.pts.material.uniforms;
        u.uColor.value.copy(vc);
        u.uPx.value = G.h / (2 * Math.tan((c0.fov * PI) / 360));
        u.uFocus.value = focus;
        u.uCocK.value = cocPx * 0.5;
        u.uMaxCoc.value = maxCoc * 2;
      }
    }
    // fur: as many shells as the subject's size on screen can show — a coat seen from afar needs few, a close-up all
    for (const f of w.furs) {
      const sub = f.sub,
        d = Math.max(0.1, cam.position.distanceTo(sub.holder.position)),
        frac = sub.height / (2 * d * Math.tan((c0.fov * PI) / 360)), // share of the frame height
        n = f.mesh.userData.shells,
        k = Math.max(Math.min(4, n), Math.min(n, Math.round(n * clamp(frac / 0.45)))); // full count from about half the frame up
      f.mesh.geometry.instanceCount = k;
      f.mesh.material.uniforms.uShells.value = k;
    }
    // grooms: strands or cards, and how many, by the subject's size on screen and the tier (Reel.real.hair.lod)
    const pxScale = G.h / (2 * Math.tan((c0.fov * PI) / 360));
    for (const gm of w.grooms) {
      const sub = gm.sub,
        d = Math.max(0.1, cam.position.distanceTo(sub.holder.position));
      const gq = gm.mesh.userData.groom.spec.quality;
      REAL.hair.apply(gm.mesh, REAL.hair.lod({ frac: sub.height / (2 * d * Math.tan((c0.fov * PI) / 360)), tier: G.tier, total: gm.mesh.userData.groom.total, quality: gq == null ? REAL.hair.quality : gq }), pxScale);
    }
    // the floor's reflection, once the fur and the grooms have their level of detail for this frame (never the last one's)
    mirrorPass(w, sh, cam, aim, t);
    mark('mirror');
    // 1 the shutter: several moments, each a sub-pixel apart, averaged
    const N = Q.sub,
      shutter = 0.5 / 24;
    for (let k = 0; k < N; k++) {
      const tk = N > 1 ? t + ((k + 0.5) / N - 0.5) * shutter : t;
      if (N > 1) pose(S, w, tk, t); // every shutter sample in the frame's own piece of the edit: a cut is never blurred
      for (const p of w.parts) p.material.uniforms.uTime.value = tk + S.i * 7.7;
      G.uKeyDir.value.copy(sd).transformDirection(cam.matrixWorldInverse);
      G.uPointPos.value.copy(G.point.position).applyMatrix4(cam.matrixWorldInverse);
      G.uTime.value = tk;
      cam.setViewOffset(G.w, G.h, JITTER[N][k][0], JITTER[N][k][1], G.w, G.h);
      cam.updateProjectionMatrix();
      rn.setRenderTarget(G.main);
      rn.setClearColor(0x000000, 1);
      rn.clear();
      // depth first: afterwards every pixel is shaded exactly once, however many hills and rocks overlap behind it
      for (const o of w.soft) o.visible = false;
      G.sky.visible = false;
      G.scene.overrideMaterial = G.depthOnly;
      rn.render(G.scene, cam);
      G.scene.overrideMaterial = null;
      G.sky.visible = true;
      for (const o of w.soft) o.visible = true;
      mark('depth');
      rn.autoClear = false;
      rn.render(G.scene, cam);
      rn.autoClear = true;
      mark('scene');
      if (N > 1) {
        G.mAcc.uniforms.tColor.value = G.main.texture;
        G.mAcc.uniforms.uW.value = 1 / N;
        G.quad.material = G.mAcc;
        rn.setRenderTarget(G.acc);
        if (k === 0) {
          rn.setClearColor(0x000000, 0);
          rn.clear();
        }
        rn.autoClear = false;
        rn.render(G.qs, G.qc);
        rn.autoClear = true;
        mark('accumulate');
      }
    }
    const src = N > 1 ? G.acc : G.main;
    cam.clearViewOffset();
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    // 2 light in the air
    const v = G.mVol.uniforms,
      haze = sh.haze == null ? L.haze : sh.haze;
    v.tDepth.value = G.main.depthTexture;
    v.tLight.value = G.lightRT.depthTexture;
    v.uInvVP.value.multiplyMatrices(cam.matrixWorld, cam.projectionMatrixInverse);
    v.uLightVP.value.copy(G.uLightVP.value);
    v.uCam.value.copy(cam.position);
    v.uSunDir.value.copy(sd);
    v.uSunCol.value.set(L.key).multiplyScalar(L.keyI * 1.3);
    v.uAmb.value.copy(fogCol).multiplyScalar(0.12);
    v.uDensity.value = 0.016 * haze;
    // aerial perspective in proportion: the air between the lens and the subject it frames holds at most AERIAL of
    // optical depth — a wide shot from 20 m does not bury the people in the haze a close-up looks through
    w.aerial = { tau: +(0.016 * haze * c0.dist).toFixed(4), capped: false };
    if (w.subs.length && 0.016 * haze * c0.dist > AERIAL) {
      v.uDensity.value = AERIAL / c0.dist;
      w.aerial.capped = true;
    }
    v.uFalloff.value = w.floating ? 0.02 : 0.22;
    v.uMaxDist.value = Math.max(30, c0.dist * 4);
    v.uSeed.value = (stillGrain() ? 0 : Math.round(t * 24) % 64) * 3.7 + S.i; // QA's texture held still: the haze's dither holds still too
    v.uGlowPos.value.copy(G.point.position);
    v.uGlowCol.value.copy(G.point.color).multiplyScalar(G.point.intensity * 0.012);
    pass(G.mVol, G.vol);
    const blur = (src2, tmp, dst, spread = 1) => {
      const bu = G.mBlur.uniforms;
      bu.tColor.value = src2.texture;
      bu.uDir.value.set(spread / tmp.width, 0);
      pass(G.mBlur, tmp);
      bu.tColor.value = tmp.texture;
      bu.uDir.value.set(0, spread / dst.height);
      pass(G.mBlur, dst);
    };
    blur(G.vol, G.volB, G.vol);
    mark('haze');
    // 3 depth of field
    const pu = G.mPre.uniforms;
    pu.tColor.value = src.texture;
    pu.tDepth.value = G.main.depthTexture;
    pu.uTexel.value.set(1 / G.w, 1 / G.h);
    pu.uNear.value = cam.near;
    pu.uFar.value = cam.far;
    pu.uFocus.value = focus;
    pu.uK.value = cocPx * 0.25; // diameter → radius, full → half resolution
    pu.uMaxCoc.value = maxCoc;
    pass(G.mPre, G.pre);
    const du = G.mDof.uniforms;
    du.tPre.value = G.pre.texture;
    du.uTexel.value.set(1 / G.pre.width, 1 / G.pre.height);
    du.uMaxCoc.value = maxCoc;
    pass(G.mDof, G.dof);
    mark('dof');
    // 4 bloom
    G.mBright.uniforms.tColor.value = src.texture;
    G.mBright.uniforms.uTexel.value.set(1 / G.w, 1 / G.h);
    pass(G.mBright, G.b1);
    blur(G.b1, G.b1b, G.b1);
    blur(G.b1, G.b2b, G.b2);
    blur(G.b2, G.b3b, G.b3);
    mark('bloom');
    // 5 lens + film → the canvas
    const fu = G.mFinal.uniforms;
    fu.tColor.value = src.texture;
    fu.tDof.value = G.dof.texture;
    fu.tVol.value = G.vol.texture;
    fu.tB1.value = G.b1.texture;
    fu.tB2.value = G.b2.texture;
    fu.tB3.value = G.b3.texture;
    fu.uBloom.value = L.bloom;
    fu.uExposure.value = L.exp * Math.pow(2, sh.exposure);
    fu.uContrast.value = L.contrast || 1;
    fu.uSat.value = L.sat == null ? 1 : L.sat;
    fu.uWB.value.fromArray(L.wb || [1, 1, 1]);
    const L0 = lit.L0 || sh.L0 || L;
    fu.uContrast0.value = L0.contrast || 1;
    fu.uSat0.value = L0.sat == null ? 1 : L0.sat;
    fu.uWB0.value.fromArray(L0.wb || [1, 1, 1]);
    fu.uShadow0.value.set(L0.shadow || '#000000');
    fu.uHigh0.value.set(L0.high || '#ffffff');
    fu.uProtect.value = sh.protect == null ? PROTECT : sh.protect;
    fu.uIso.value = isoOf(fu.uExposure.value, L);
    fu.uShadow.value.set(L.shadow || '#000000');
    fu.uHigh.value.set(L.high || '#ffffff');
    fu.uSeed.value = (stillGrain() ? 0 : Math.round(t * 24) % 997) + S.i * 37; // the grain is the film's texture: held still when QA holds the texture still
    pass(G.mFinal, null);
    mark('lens');
    G.last = { S, w, sh, t, focus, fov: c0.fov, op: c0.op, lens: c0.lens, edit: c0.edit, lit }; // what Reel.real.probe() reads: nothing drawn depends on it
  }

  /**
   * What the last rendered frame shows, for the quality gate (tools/realism.py, `reely frames`): the lens, the focus
   * distance, the key light's direction from the camera, and every eye in the shot — its centre and radius in frame px,
   * its distance from the lens. Read-only: it never changes a pixel. null before the first realistic frame.
   */
  function probeOf(L) {
    const cam = G.camera,
      v = new T3.Vector3(),
      e = new T3.Vector3(),
      toPx = p => [((p.x + 1) / 2) * W, ((1 - p.y) / 2) * H];
    const fwd = new T3.Vector3();
    cam.getWorldDirection(fwd);
    const subjects = L.w.subs.map((sub, i) => {
      const eyes = [];
      sub.holder.traverse(o => {
        if (!o.userData || o.userData.eyeR == null || !o.visible) return;
        o.getWorldPosition(v);
        const dist = v.distanceTo(cam.position),
          r = o.userData.eyeR * o.getWorldScale(e).x;
        const p = v.clone().project(cam),
          rpx = (r / (2 * dist * Math.tan((L.fov * PI) / 360))) * H;
        // where the eye looks: its +z axis in the world, against the way to the lens
        const ax = new T3.Vector3(0, 0, 1).transformDirection(o.matrixWorld),
          toCam = cam.position.clone().sub(v).normalize();
        const pu = o.userData.pupil;
        eyes.push({
          x: toPx(p)[0],
          y: toPx(p)[1],
          r: rpx,
          dist,
          front: p.z < 1 && ax.dot(toCam) > 0,
          toLens: ax.dot(toCam),
          dir: [ax.x, ax.y, ax.z], // where it looks, in the world
          pupil: pu ? pu.scale.x * (pu.geometry.parameters.radius / o.userData.eyeR) : null, // the pupil's radius / the eyeball's
          catch: o.userData.catch ? o.userData.catch.userData.shape : null, // the catchlight: the light's shape (a person's eye) or null (a dot)
          local: [o.position.x / o.userData.eyeR, o.position.y / o.userData.eyeR, o.position.z / o.userData.eyeR], // in its parent, in eye radii
        });
      });
      const name = sub.spec.object || sub.def.name,
        bb = new T3.Box3().setFromObject(sub.holder),
        xs = [],
        ys = [];
      if (!bb.isEmpty())
        for (let k = 0; k < 8; k++) {
          const q = new T3.Vector3(k & 1 ? bb.max.x : bb.min.x, k & 2 ? bb.max.y : bb.min.y, k & 4 ? bb.max.z : bb.min.z).project(cam),
            [px, py] = toPx(q);
          xs.push(px);
          ys.push(py);
        }
      const box = xs.length ? { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) } : null;
      // the face rig's weights at t (styles/_cast.js faceAt): the lids, for the blink cadence
      let rig = null,
        complexion = null,
        translucency = null,
        bodyN = null,
        clothN = null,
        acting = null,
        b16 = null;
      sub.holder.traverse(o => {
        if (!b16 && o.userData && o.userData.stage16) b16 = o.userData.stage16;
        if (!acting && o.userData && o.userData.acting) acting = o.userData.acting;
        if (!rig && o.userData && o.userData.rig && typeof o.userData.rig === 'object') rig = o.userData.rig;
        if (!complexion && o.userData && o.userData.complexion) complexion = o.userData.complexion;
        if (!translucency && o.userData && o.userData.translucency) translucency = o.userData.translucency;
        if (!bodyN && o.userData && o.userData.body) bodyN = o.userData.body;
        if (!clothN && o.userData && o.userData.cloth) clothN = o.userData.cloth;
      });
      // the body's joints in the world (metres): the idle's breath, stance, shoulders and hands (tools/realism.py idle)
      const W3 = n => {
          if (!n) return null;
          const v = n.getWorldPosition(new T3.Vector3());
          return [+v.x.toFixed(5), +v.y.toFixed(5), +v.z.toFixed(5)];
        },
        body = bodyN ? { hips: W3(bodyN.hips), chest: W3(bodyN.chest), shoulders: bodyN.shoulders.map(W3), hands: bodyN.hands.map(h => h.map(W3)) } : null;
      const fa = rig && REAL.cast && REAL.cast.faceAt ? REAL.cast.faceAt(rig, L.t) : null,
        fw = fa ? fa.weights : null,
        face = fw
          ? {
              blink: Math.max(fw.blinkL || 0, fw.blinkR || 0),
              smile: fw.smile || 0,
              jaw: fw.jawOpen || 0,
              brow: (fw.browUp || 0) - (fw.browDown || 0),
              squint: fw.squint || 0,
              raise: fw.browRaise || 0, // one brow (stage 14: doubt)
              nod: +fa.head.nod.toFixed(4), // the head's nod (stage 15: a listener's nods, a flinch pulls back)
              // the lips' channels (stage 13: they follow the aligned phonemes)
              lips: { close: fw.mouthClose || 0, wide: fw.mouthWide || 0, round: fw.mouthRound || 0, fv: fw.mouthFV || 0, teeth: fw.mouthTeeth || 0 },
            }
          : null;
      // a person for the realism grade: the realistic cast and the face — never the stylized cast, which stays stylized
      const stylized = !!(REAL.cast && REAL.cast.useStylized && REAL.cast.useStylized(name, sub.spec.options || {}));
      // the cloth (styles/_cast.js, stage 6): its creases' amounts this frame, the garments that carry them, the skirt's swing
      const cloth = clothN ? JSON.parse(JSON.stringify(clothN)) : null;
      // the gestures and the emotions (stage 14): the plan drawn from the say, and what each arm does at t
      const act = rig && (rig.gestures || rig.emotions) ? rig : acting,
        gesture =
        act && (act.gestures || act.emotions) && REAL.cast && REAL.cast.gestureAt
          ? {
              plan: (act.gestures || []).map(e => ({ kind: e.kind, side: e.side, at: +e.ts.toFixed(3) })),
              emotions: (act.emotions || []).map(e => ({ id: e.id, word: e.word, at: +(e.t0 + 0.2).toFixed(3) })),
              now: REAL.cast.gestureAt(act.gestures || [], L.t).map(g => ({ kind: g.kind, w: +g.w.toFixed(3), lift: +g.lift.toFixed(3), open: +g.open.toFixed(3) })),
            }
          : null;
      // bodies in the set (stage 16): the walk now (the ankles where the IK put them, which feet are planted), the pose and
      // its seat, the thing in the hand and how close the fingers are around it
      let walk = null,
        hold = null;
      const posed = b16 && b16.place ? b16.place.pose : 'stand';
      if (b16 && b16.plan) {
        const W = REAL.cast.walkAt(b16.plan, L.t),
          P = b16.plan;
        walk = {
          s: +W.s.toFixed(4),
          D: +P.D.toFixed(4),
          speed: +W.speed.toFixed(4),
          moving: +W.moving.toFixed(4),
          heading: +W.heading.toFixed(4),
          pos: [+sub.holder.position.x.toFixed(4), +sub.holder.position.z.toFixed(4)],
          from: P.from,
          to: P.to,
          t0: +P.t0.toFixed(3),
          end: +P.end.toFixed(3),
          falls: P.falls.map(f => +f.t.toFixed(3)),
          feet: W.feet.map((f, k) => ({ planted: f.planted, swing: +f.swing.toFixed(3), ankle: W3(b16.bones.feet[k]), toe: W3(b16.bones.toes[k]), plan: [+f.x.toFixed(4), +f.z.toFixed(4)] })),
        };
      }
      if (b16 && b16.held && b16.prop) {
        const c = b16.prop.getWorldPosition(new T3.Vector3()),
          ax = new T3.Vector3(0, 1, 0).applyQuaternion(b16.prop.getWorldQuaternion(new T3.Quaternion())),
          palm = b16.palmAt(),
          tips = b16.tipGaps().map(v => (v == null ? null : +v.toFixed(4))); // each fingertip's gap to the thing's surface
        hold = { object: b16.held.object, side: b16.held.side, at: [+c.x.toFixed(4), +c.y.toFixed(4), +c.z.toFixed(4)], axis: [+ax.x.toFixed(4), +ax.y.toFixed(4), +ax.z.toFixed(4)], palm: [+palm.x.toFixed(4), +palm.y.toFixed(4), +palm.z.toFixed(4)], gap: +c.distanceTo(palm).toFixed(4), tips };
      }
      // the pose: its seat's (or edge's) height, a lean's edge in the world and the ankles (the incline from the heels)
      const hs16 = sub.holder.scale.x || 1,
        edgeV = b16 && b16.place && b16.place.pose === 'lean' ? sub.holder.localToWorld(new T3.Vector3(0, b16.place.y / hs16, b16.place.edge / hs16)) : null,
        edge16 = edgeV ? [+edgeV.x.toFixed(5), +edgeV.y.toFixed(5), +edgeV.z.toFixed(5)] : null,
        pose16 = b16 ? { pose: posed, seat: b16.place ? b16.place.y : null, about: b16.place ? b16.place.about || null : null, edge: edge16, feet: b16.bones.feet.map(W3), skirt: b16.skirtThrough() } : null;
      // what the person looks like (stage 24: a likeness shows here): the tone, the hair and the eyes the spec resolved
      const so = sub.spec.options || {},
        look = REAL.cast && REAL.cast.MEMBERS && REAL.cast.MEMBERS[name] ? (sp0 => ({ tone: sp0.skin, hair: sp0.hair.style, hairColor: sp0.hair.color, eyes: sp0.eyes, shape: REAL.cast.shapeOf(so.shape), likeness: so.likeness ? (REAL.cast.likeness() || {}).digest || null : null }))(REAL.cast.humanSpec(name, so)) : null;
      // the world alive (stage 17): the breath this subject shows (its flow, the puffs alive, the mouth in frame px), and an
      // animal's watching of the speaker (look 1: on the speaker; yaw, pitch: the head's turn toward it; ears)
      const vp = L.w.vapour && L.w.vapour.find(x => x.sub === sub),
        vapour = vp && vp.last ? { flow: vp.last.flow, puffs: vp.last.puffs, mouth: toPx(new T3.Vector3().fromArray(vp.last.mouth).project(cam)).map(x => +x.toFixed(1)) } : null;
      let watch = null;
      sub.holder.traverse(o => {
        if (!watch && o.userData && o.userData.watch) watch = JSON.parse(JSON.stringify(o.userData.watch));
      });
      return { i, object: name, box, face, stylized, look, complexion, translucency, body, cloth, gesture, vapour, watch, walk, pose: pose16, hold, grounded: !!sub.grounded, idleSeed: sub.idleSeed, person: !stylized && (['man', 'woman', 'elder', 'child', 'face'].includes(name) || (!!sub.spec.model && eyes.length === 2)), eyes };
    });
    const key = (L.w.keyDir || new T3.Vector3(0, 1, 1)).clone().normalize(),
      // the key's angle off the lens axis, seen from the subject (0: on the axis, 90: a side light)
      keyAngle = (Math.acos(clamp(-fwd.dot(key), -1, 1)) * 180) / PI,
      right = new T3.Vector3().crossVectors(fwd, cam.up).normalize();
    return {
      scene: L.S.i,
      t: L.t,
      lens: L.lens == null ? L.sh.lens : L.lens,
      fstop: L.sh.fstop,
      fov: L.fov,
      head: !!L.sh.head,
      light: L.sh.lightName,
      focus: L.focus,
      key: { angle: keyAngle, side: right.dot(key) >= 0 ? 'right' : 'left', elevation: (Math.asin(clamp(key.y, -1, 1)) * 180) / PI },
      // the set (stage 7): its name, its depth layers, the floor's mirror and the contact shadows this frame, the air, the haze
      set: {
        name: L.sh.setName,
        layers: { back: !!L.sh.set.fg || L.w.grp.children.length > 1, fg: !!L.w.fg },
        mirror: +(G.uMirrorOn.value * (L.w.mirrorAmt || 0)).toFixed(3),
        contact: +G.uContactK.value.toFixed(3),
        air: L.sh.particles.map(p => p.type),
        practical: !!(L.w.practical && L.w.practical.intensity > 0),
        aerial: L.w.aerial || null,
      },
      // the camera (stage 8): its move, the operator's hands (0…1) and what they did this frame (degrees; lift in metres),
      // where it stands; the coverage plan's word on this scene and the opening rack onto the key word
      camera: {
        move: L.sh.moveName,
        handheld: handheldOf(L.sh, L.w),
        pan: +(((L.op && L.op.pan) || 0) * 180 / PI).toFixed(5),
        tilt: +(((L.op && L.op.tilt) || 0) * 180 / PI).toFixed(5),
        roll: +(((L.op && L.op.roll) || 0) * 180 / PI).toFixed(5),
        lift: +(((L.op && L.op.lift) || 0)).toFixed(6),
        angle: L.edit && L.edit.angle != null ? angleFrame(L.w, L.edit.angle).angle : L.sh.angle,
        pos: [+cam.position.x.toFixed(4), +cam.position.y.toFixed(4), +cam.position.z.toFixed(4)],
        dir: [+fwd.x.toFixed(5), +fwd.y.toFixed(5), +fwd.z.toFixed(5)],
      },
      // the post chain (stage 9): how far skin keeps the rig's grade, the film's push and the grain it brings, the halation
      post: { look: L.sh.lookName, protect: G.mFinal.uniforms.uProtect.value, iso: +G.mFinal.uniforms.uIso.value.toFixed(3), grain: +(G.mFinal.uniforms.uGrain.value * (1 + 0.55 * G.mFinal.uniforms.uIso.value)).toFixed(4), halation: G.mFinal.uniforms.uHalation.value },
      coverage: L.sh.coverage && (L.sh.coverage.eyeline != null || L.sh.coverage.screen || L.sh.coverage.crossed) ? JSON.parse(JSON.stringify(L.sh.coverage)) : null,
      keyWord: L.sh.keyWord,
      world: worldNow(L),
      // graphics in the world (stage 18): each waveform's voice level, its height (of its full height) and where its
      // middle lands in the frame
      graphics: (L.w.graphics || []).map(g => {
        const c = g.mesh.parent.localToWorld(new T3.Vector3()).project(cam);
        return Object.assign({ type: g.type, x: +toPx(c)[0].toFixed(2), y: +toPx(c)[1].toFixed(2) }, g.state);
      }),
      // the edit inside the scene (modules/edit.js): which coverage angle this frame shows, the punch-in, the piece's number
      edit: L.edit || null,
      insert: L.S.insertOf != null ? { scene: L.S.insertOf } : null,
      subjects,
    };
  }
  /**
   * The world alive at the probed time (stage 17): the light track's two rigs and how far between (and the key it gives),
   * each kind of weather's level and the ground's wetness, the set's lamps, the screen, the cold. Pure functions of t
   * (styles/_world.js), so a probe series reads them at every time without rendering.
   */
  function worldNow(P) {
    const sh = P.sh,
      w = P.w,
      t = P.t,
      lit = lightAt(sh, t),
      wn = sh.weather ? REAL.world.weatherAt(sh.weather, t) : null,
      r4 = v => +(+v).toFixed(4);
    let glass = 0;
    w.grp.traverse(o => o.userData && o.userData.glass && glass++);
    return {
      light: { from: lit.from, to: lit.to, k: r4(lit.k), track: !!sh.lightTrack, key: lit.L.key, keyI: r4(lit.L.keyI), sun: lit.L.sun.map(r4), amb: r4(lit.L.amb) },
      weather: wn ? Object.fromEntries(Object.entries(wn).map(([k, v]) => [k, r4(v)])) : null,
      practical: w.practical ? { mode: sh.lamps, level: r4(lampLevel(w, sh, lit, t)), intensity: r4(w.practical.intensity) } : null,
      screen: sh.screen ? { level: r4(REAL.world.screenAt(sh.screen, t, w.seedW + 11)), color: sh.screen.color, at: w.screenNow && w.screenNow.at } : null,
      cold: sh.cold,
      vapour: w.vapour.length,
      glass,
    };
  }
  /** The last rendered frame, as probeOf describes it. */
  const probe = () => (G.last ? probeOf(G.last) : null);
  /**
   * The same description at each scene time of `times` for the scene last rendered, without rendering: the world is
   * posed at t (a pure function of t), described, and posed back at the rendered frame's time. Behaviour over time —
   * blinks, saccades, the idle's drift — costs no pixels (tools/realism.py's series parts).
   */
  function probeSeries(times) {
    const L = G.last;
    if (!L) return null;
    const out = (times || []).map(t => {
      const c = pose(L.S, L.w, t);
      return probeOf({ S: L.S, w: L.w, sh: L.sh, t, focus: focusAt(L.w, c, t), fov: c.fov, op: c.op, lens: c.lens, edit: c.edit });
    });
    pose(L.S, L.w, L.t);
    return out;
  }
  REAL.probe = probe;
  REAL.probeSeries = probeSeries;

  // ── 2D overlay paint: frosted, softly shadowed shapes over the picture ───
  function fill(ctx, P, o = {}) {
    const g = o.grow == null ? 1 : clamp(o.grow);
    if (g <= 0 || P.length < 3) return;
    const b = bbox(P),
      cx = o.cx == null ? b[0] + b[2] / 2 : o.cx,
      cy = o.cy == null ? b[1] + b[3] / 2 : o.cy,
      k = g < 1 ? ease.outCubic(g) : 1,
      color = o.color || PAL.amber;
    ctx.save();
    ctx.globalAlpha *= (o.alpha == null ? 1 : clamp(o.alpha)) * clamp(g * 3);
    if (k !== 1) {
      ctx.translate(cx, cy);
      ctx.scale(k, k);
      ctx.translate(-cx, -cy);
    }
    if (o.shadow !== false) R.shadow(ctx, 'rgba(0,0,0,.45)', 30, 0, 14);
    ctx.fillStyle = grad.linear(ctx, b[0], b[1], b[0], b[1] + b[3], [R.shade(color, 0.16), color, R.shade(color, -0.22)]);
    trace(ctx, P, true, o.smooth);
    ctx.fill();
    R.noShadow(ctx);
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255,255,255,.4)';
    ctx.stroke();
    ctx.restore();
  }
  function stroke(ctx, P, o = {}) {
    const k = o.progress == null ? 1 : clamp(o.progress);
    if (k <= 0 || P.length < 2) return;
    const d = spline.sample(P, !!o.closed, 8),
      part = k < 1 ? spline.trim(d, 0, k) : d;
    if (part.length < 2) return;
    ctx.save();
    ctx.globalAlpha *= o.alpha == null ? 1 : clamp(o.alpha);
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.lineWidth = o.pencil ? 3 : o.width || 10;
    ctx.save();
    ctx.translate(0, 5);
    ctx.strokeStyle = 'rgba(0,0,0,.4)';
    trace(ctx, part, false);
    ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = o.color || '#ffffff';
    trace(ctx, part, false);
    ctx.stroke();
    ctx.restore();
  }
  function dot(ctx, x, y, r, o = {}) {
    if (r <= 0) return;
    const color = o.color || PAL.amber;
    ctx.save();
    ctx.globalAlpha *= o.alpha == null ? 1 : clamp(o.alpha);
    if (r > 8) {
      ctx.fillStyle = 'rgba(0,0,0,.32)';
      shapes.circle(ctx, x, y + r * 0.2, r * 1.03);
      ctx.fill();
    }
    ctx.fillStyle = grad.radial(ctx, x, y, 0, r, [R.shade(color, 0.45), color, R.shade(color, -0.3)], x - r * 0.35, y - r * 0.4);
    shapes.circle(ctx, x, y, r);
    ctx.fill();
    ctx.restore();
  }
  const POSES = {};
  for (const k of Object.keys(R.POSES)) POSES[k] = {};
  /** A diagram over the shot darkens it; pins (stage 18) are graphics in the shot and leave it as it is. */
  const calmGround = S => (S.blocks && !(S.blocks.length && S.blocks.every(b => b && b.type === 'pin'))) || !S.def.shot;

  R.style({
    id: 'realistic',
    requires: ['three', 'hair', 'skin', 'models', 'gltf', 'cast', 'sets', 'grammar', 'acoustics', 'world'],
    gpu: true, // a real GPU renders it live; on a CPU the tiers above keep previews quick and `record.py` still renders at full quality
    palette: PAL,
    fonts: { display: 'Playfair Display', body: 'Space Grotesk' },
    tiers: TIERS,
    contrast: () => '#ffffff',
    init,
    resize,
    /** The shot is the background: render it, then put it on the 2D frame. */
    background(ctx, S, t) {
      if (R.qa && R.qa.marking) {
        // a render only for its reports (Reel.marks, foley's onsets): the shot reports no box, so it is not lit at all —
        // a flat ground at the page colour, under the blocks' own dimming, keeps the 2D layer exactly where it is
        ctx.fillStyle = (window.__VIDEO_META__ && window.__VIDEO_META__.bg) || '#05070c';
        ctx.fillRect(0, 0, W, H);
        if (calmGround(S)) {
          ctx.fillStyle = 'rgba(6,8,14,.42)';
          ctx.fillRect(0, 0, W, H);
        }
        return;
      }
      renderShot(S, t);
      // The finished pixels are read back and handed over through a 2D canvas, scaled with plain bilinear filtering:
      // 2D → 2D is exactly repeatable, which the browser's high-quality resampling is not (±1 in a few dozen pixels).
      const gl = G.renderer.getContext(),
        cw = G.canvas.width,
        ch = G.canvas.height;
      if (!G.copy || G.copy.width !== cw || G.copy.height !== ch) {
        G.copy = makeCanvas(cw, ch, true);
        G.copyCtx = G.copy.getContext('2d');
        G.image = G.copyCtx.createImageData(cw, ch);
      }
      G.renderer.setRenderTarget(null);
      gl.readPixels(0, 0, cw, ch, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(G.image.data.buffer));
      G.copyCtx.putImageData(G.image, 0, 0);
      ctx.save();
      ctx.translate(0, H); // GL rows run bottom-up
      ctx.scale(1, -1);
      ctx.drawImage(G.copy, 0, 0, W, H);
      ctx.restore();
      if (calmGround(S)) {
        // diagrams need a calm ground: darken the stage a little behind them
        ctx.fillStyle = 'rgba(6,8,14,.42)';
        ctx.fillRect(0, 0, W, H);
      }
    },
    blank(ctx) {
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, W, H);
    },
    /** Grain, vignette and bloom live in the lens pass; nothing to add in 2D. */
    texture() {},
    /** Scrims so the title and the captions read over any shot. */
    decorate(ctx) {
      const Z = R.ZONES,
        top = Z.title.y + Z.title.h + 140, // 640 at 9:16: under the title band
        bot = Z.captions.y - 40; // 1300 at 9:16: over the captions
      ctx.fillStyle = grad.linear(ctx, 0, 0, 0, top, ['rgba(0,0,0,.62)', 'rgba(0,0,0,.3)', 'rgba(0,0,0,0)']);
      ctx.fillRect(0, 0, W, top);
      ctx.fillStyle = grad.linear(ctx, 0, bot, 0, H, ['rgba(0,0,0,0)', 'rgba(0,0,0,.5)']);
      ctx.fillRect(0, bot, W, H - bot);
    },
    aspects: ['9:16', '16:9', '1:1'], // the frames it draws (//@aspect): the lens's long side follows the frame's
    /** There is no cartoon host here: the subject of the shot is the character. S.char() draws a small light. */
    character: {
      name: 'Lumen',
      poses: POSES,
      inStage: true,
      draw(ctx, pose, t) {
        const r = 70 + Math.sin(t * 1.6) * 5;
        ctx.fillStyle = grad.radial(ctx, 0, -200, 0, r * 2.4, ['rgba(255,236,200,.95)', 'rgba(255,196,107,.35)', 'rgba(255,196,107,0)']);
        shapes.circle(ctx, 0, -200, r * 2.4);
        ctx.fill();
      },
    },
    titleStyle: {
      font: 'display',
      weight: 700,
      size: 92,
      lineHeight: 1.1,
      tracking: 0,
      effect: 'rise',
      stagger: 0.08,
      dur: 0.8,
      color: '#ffffff',
      accent: PAL.accent,
      y: 330,
      maxWidth: 900,
      paint(ctx, w) {
        ctx.save();
        R.shadow(ctx, 'rgba(0,0,0,.55)', 24, 0, 4);
        ctx.fillStyle = w.em ? PAL.accent : '#ffffff';
        ctx.fillText(w.text, w.x, w.y);
        ctx.restore();
      },
    },
    captionStyle: { chip: 'rgba(8,10,14,.72)', color: '#ffffff', highlight: PAL.accent, activeColor: '#101216' },
    transition: { type: 'dissolve', duration: 0.9, ease: 'ioSine' },
    sfxPalette: {
      signature: ['swell', 'glassPing', 'boom'],
      transition: { fx: 'swell', gain: 0.5 },
      title: { fx: 'glassPing', gain: 0.25 },
      accent: { fx: 'boom', gain: 0.5 },
      reverb: { size: 3.2, wet: 0.3 },
      tone: 0.9,
      mood: 'wonder',
    },
    paint: { fill, stroke, dot },
    /** The shots' own sound (styles/_acoustics.js): room tone, cloth, shuffles and footfalls in the set's room — audio.js. */
    soundscape: (video, env) => REAL.acoustics.plan(video, env),
    /** Build-time checks of every shot (names and word anchors), run by build.py in Node. */
    validate(video) {
      const problems = [];
      let worn = false; // does a person wear the video's likeness (//@likeness)?
      // a scene's shot, and the shot of each of its B-roll inserts (modules/edit.js: `insert: { shot }`, its own clock)
      (video.scenes || []).forEach((sc, i) => {
        if (!sc) return;
        check(sc.shot, sc, i, `scene ${i + 1} shot`, false);
        const ins = sc.insert == null ? [] : Array.isArray(sc.insert) ? sc.insert : [sc.insert];
        ins.forEach((x, k) => x && x.shot && check(x.shot, Object.assign({}, sc, { say: '' }), i, `scene ${i + 1} insert${ins.length > 1 ? ` ${k + 1}` : ''} shot`, true));
      });
      function check(d, sc, i, where, insert) {
        if (!d) return;
        if (typeof d === 'string') {
          const p = REAL.parse(d);
          if (p.unknown.length) problems.push(`${where}: did not understand ${p.unknown.map(w => JSON.stringify(w)).join(', ')} in ${JSON.stringify(d)} — see \`reely real\` for the words a shot knows`);
          d = p.shot;
        }
        const
          has = (table, v, what) => v == null || REAL[table][v] || problems.push(`${where}: ${what} "${v}" is unknown (have: ${Object.keys(REAL[table]).join(', ')})`);
        for (const s of d.subject == null ? [] : Array.isArray(d.subject) ? d.subject : [d.subject]) {
          if (s && typeof s === 'object' && s.model != null) {
            if (typeof s.model !== 'string' || !/\.(glb|gltf)$/i.test(s.model)) problems.push(`${where}: subject model ${JSON.stringify(s.model)} — name a .glb or .gltf file next to the scene file`);
            if (s.object) problems.push(`${where}: a subject is a library name (object) or a model file (model), not both`);
            continue;
          }
          has('subjects', typeof s === 'string' ? s : s && s.object, 'subject');
          if (REAL.cast) problems.push(...REAL.cast.validate(typeof s === 'string' ? { object: s } : s, sc, where));
          const lk = s && typeof s === 'object' && s.options ? s.options.likeness : null;
          if (lk != null && lk !== false) {
            if (REAL.cast && REAL.cast.MEMBERS[s.object]) worn = true;
            else problems.push(`${where}: subject ${s && s.object} options.likeness: a likeness is a person's — the cast's people are ${REAL.cast ? Object.keys(REAL.cast.MEMBERS).join(', ') : 'man, woman, elder, child'}`);
          }
          // times inside a subject's options (an egg's crack track, its pip) may be word anchors: check them now
          const o = s && typeof s === 'object' ? s.options || {} : {},
            times = (Array.isArray(o.crack) ? o.crack.map(x => x && x[0]) : [])
              .concat(typeof o.pip === 'string' ? [o.pip] : [])
              .concat(Array.isArray(o.gaze) && Array.isArray(o.gaze[0]) ? o.gaze.map(x => x && x[0]).filter(x => typeof x === 'string') : []) // a gaze track's times
              .concat(o.walk && typeof o.walk === 'object' && typeof o.walk.at === 'string' ? [o.walk.at] : []); // when a walk starts
          // stage 16: a sitter needs the set's seat (or a height), a leaner its edge (or a height)
          const setDef = REAL.sets[d.set || 'studio'];
          for (const [pz, kind, own, what] of [['sit', 'seats', 'seat', 'a seat'], ['lean', 'leans', 'lean', 'an edge to lean on']])
            if (o.pose === pz && !(own in o) && !(setDef && setDef[kind] && setDef[kind].length)) {
              const have = Object.keys(REAL.sets).filter(n => REAL.sets[n][kind] && REAL.sets[n][kind].length);
              problems.push(`${where}: subject ${s.object} options.pose '${pz}': the set ${d.set || 'studio'} has no ${what} (${have.map(n => `${n}: ${REAL.sets[n][kind][0].about}`).join(', ')}) — use one of those sets, or give options.${own}: a height in metres and the subject's at`);
            }
          for (const t of times) {
            try {
              R.timeOf(i, t);
            } catch (e) {
              problems.push(`${where}: subject ${s.object} options: ${e.message.replace(/^scene \d+: /, '')}`);
            }
          }
        }
        has('sets', d.set, 'set');
        if (!Array.isArray(d.light)) has('lights', d.light, 'light'); // keys of rigs: REAL.world.validate below
        if (REAL.world) problems.push(...REAL.world.validate(d, where, t => R.timeOf(i, t))); // stage 17: light keys, weather, practical, screen, cold
        const ang = d.camera && typeof d.camera === 'object' ? d.camera.angle : null;
        if (ang != null && typeof ang !== 'number' && !(ang in VIEWS)) problems.push(`${where}: camera angle ${JSON.stringify(ang)} — degrees around the subject, or ${Object.keys(VIEWS).join(', ')}`);
        has('looks', d.look, 'look');
        has('moves', typeof d.camera === 'string' ? d.camera : d.camera && d.camera.move, 'camera move');
        for (const p of d.particles == null ? [] : Array.isArray(d.particles) ? d.particles : [d.particles]) has('particles', typeof p === 'string' ? p : p && p.type, 'particles');
        if (d.gobo && !['blinds', 'window', 'leaves'].includes(d.gobo)) problems.push(`${where}: gobo must be blinds, window or leaves`);
        if (d.contact != null && d.contact !== false && d.contact !== true) problems.push(`${where}: contact — true (the default: the floor darkens under whatever stands on it) or false`);
        if (d.foreground != null && d.foreground !== false && d.foreground !== true) problems.push(`${where}: foreground — true (the default where the set has one: a wall edge or a pillar close to the lens) or false`);
        if (d.reflections != null && d.reflections !== false && d.reflections !== true && !(typeof d.reflections === 'number' && d.reflections >= 0 && d.reflections <= 2))
          problems.push(`${where}: reflections — true (the default: as polished as the floor is), false, or a number 0…2 that scales the floor's mirror`);
        if (d.protect != null && !(typeof d.protect === 'number' && d.protect >= 0 && d.protect <= 1)) problems.push(`${where}: protect — 0…1, how far a skin pixel keeps the light rig's own grade under the look (default 0.65; 0 for mono)`);
        if (d.line != null && d.line !== false && d.line !== 'cross') problems.push(`${where}: line — false (the 180° rule leaves this shot alone) or 'cross' (the camera crosses the line on purpose: the screen sides turn from here on)`);
        const hh = d.camera && typeof d.camera === 'object' ? d.camera.handheld : null;
        if (hh != null && hh !== false && !(typeof hh === 'number' && hh >= 0 && hh <= 1)) problems.push(`${where}: camera handheld — a number 0…1 (0: locked off, 0.25: the subtle hold a moving shot of a person gets, 1: handheld) or false`);
        if (Array.isArray(d.focus) && Array.isArray(d.focus[0]))
          for (const [t] of d.focus) {
            if (insert) {
              if (typeof t !== 'number') problems.push(`${where}.focus: ${JSON.stringify(t)} — an insert keeps its own clock: seconds into the insert`);
              continue;
            }
            try {
              R.timeOf(i, t);
            } catch (e) {
              problems.push(`${where}.focus: ${e.message.replace(/^scene \d+: /, '')}`);
            }
          }
      }
      // graphics in the world (stage 18): a glowing waveform in the air
      (video.scenes || []).forEach((sc, i) => {
        let d = sc && sc.shot;
        if (typeof d === 'string') d = REAL.parse(d).shot;
        if (!d || d.graphics == null) return;
        const list = Array.isArray(d.graphics) ? d.graphics : [d.graphics];
        list.forEach((g0, n) => {
          const g = typeof g0 === 'string' ? { type: g0 } : g0,
            where = `scene ${i + 1} shot.graphics[${n}]`,
            types = Object.keys(GRAPHIC_KEYS);
          if (!g || typeof g !== 'object' || !GRAPHIC_KEYS[g.type]) {
            const ty = g && typeof g === 'object' ? g.type : g;
            problems.push(`${where}: type ${JSON.stringify(ty)} is not a graphic of the shot${typeof ty === 'string' ? nearOf(ty, types) : ''} (have: ${types.join(', ')})`);
            return;
          }
          const ok = GRAPHIC_KEYS[g.type];
          for (const k of Object.keys(g))
            if (!ok.includes(k)) problems.push(`${where}: unknown key '${k}'${nearOf(k, ok)} (a ${g.type} takes ${ok.filter(x => x !== 'type').join(', ')})`);
          const num = (k, lo, hi, what) => g[k] != null && !(typeof g[k] === 'number' && g[k] >= lo && g[k] <= hi) && problems.push(`${where}.${k}: ${what} — got ${JSON.stringify(g[k])}`);
          num('width', 0.05, 20, 'metres across, 0.05…20');
          num('height', 0.01, 10, 'metres from crest to trough at full voice, 0.01…10');
          num('glow', 0, 4, 'how bright it glows, 0…4');
          num('light', 0, 2, 'how much it lights the haze and what is near, 0…2');
          num('turn', -180, 180, 'degrees about the vertical, −180…180');
          if (g.at != null && !(['front', 'beside', 'above'].includes(g.at) || (Array.isArray(g.at) && g.at.length === 3 && g.at.every(Number.isFinite))))
            problems.push(`${where}.at: 'front', 'beside', 'above' or a point [x, y, z] in metres — got ${JSON.stringify(g.at)}`);
          if (g.color != null && !/^#[0-9a-f]{6}$/i.test(String(g.color))) problems.push(`${where}.color: a colour '#rrggbb' — got ${JSON.stringify(g.color)}`);
          if (g.audio != null && g.audio !== 'voice') problems.push(`${where}.audio: 'voice' (the narration) — the only sound a waveform listens to yet; got ${JSON.stringify(g.audio)}`);
          for (const k of ['from', 'to'])
            if (g[k] != null)
              try {
                R.timeOf(i, g[k]);
              } catch (e) {
                problems.push(`${where}.${k}: ${e.message.replace(/^scene \d+: /, '')}`);
              }
        });
      });
      problems.push(...REAL.acoustics.validate(video)); // soundscape: false | { tone, cloth, steps, room } (styles/_acoustics.js)
      const L = REAL.cast && REAL.cast.likeness ? REAL.cast.likeness() : null;
      if (L && !worn) problems.push(`//@likeness ${L.file}: no person in the video wears it — add  likeness: true  to the options of the person it is (a man, woman, elder or child in a shot)`);
      return problems;
    },
    /** The build's warnings: every crossing of the line between shots of the same pair (styles/_grammar.js). */
    warnings(video) {
      const shots = coverageShots(video);
      return REAL.grammar.warnings(REAL.grammar.plan(shots), shots);
    },
  });
  REAL.TIERS = TIERS;
  REAL.mat = (kind, over) => mat(kind, over); // for the cast and the hair & skin library (styles/_cast.js)
  REAL.fur = (base, o) => fur(base, o);
  REAL.gl = () => G; // the live GL state, for tools and tests
  REAL.SIZES = SIZES;
  REAL.VIEWS = VIEWS; // the named views a camera angle (and a coverage angle, modules/edit.js) may take
  REAL.MATS = MATS;
})(window.Reel);
