/*!
 * styles/_skin.js — skin, eyes and clothing materials for the realistic renderer (loaded by styles/realistic.js)
 * ─────────────────────────────────────────────────────────────────────────────
 *   Reel.real.skin.tone(3) / tone('#8d5a3c')          → the base colour of a Fitzpatrick type 1–6 (fractions blend)  (pure)
 *   Reel.real.skin.params({ tone, age, oil, freckles }) → mat('skin', …) overrides: the skin model                     (pure)
 *   Reel.real.skin.regions(skin, { cheeks, nose, ears, lips })   → sculpt `paint` parts: redness and the lips           (pure)
 *   Reel.real.patches.skin / .weave                    → shader patches mat() applies (realistic.js reads them)
 *   Reel.real.eyes.sclera(T3, colour, seed) · .iris(T3, tex, o)  → the eye's veined sclera texture, the refracting iris
 *
 * The skin model: diffuse light scattered under the surface as a wrapped, red-shifted terminator that widens where the
 * surface curves (pre-integrated by curvature from the screen derivatives); two specular lobes — an oily one (the clear
 * coat: tight, strength from `oil`) over a broad sheen one (the base layer) — and peach fuzz (sheen); micro-normals of
 * pores and fine wrinkles from the noise volume, faded below a pixel so they never shimmer; mottling and freckles.
 * Cloth: a sheen lobe and a woven micro-normal; leather and metals are presets (styles/realistic.js MATS).
 */
(function (R) {
  'use strict';
  const REAL = (R.real = R.real || {});
  const SKIN = (REAL.skin = REAL.skin || {});
  const PATCH = (REAL.patches = REAL.patches || {});
  const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
  const hex2 = c => {
    const n = parseInt(c.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  const toHex = a => '#' + a.map(v => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('');
  const mixHex = (a, b, k) => toHex(hex2(a).map((v, i) => v + (hex2(b)[i] - v) * k));

  // ── tone ─────────────────────────────────────────────────────────────────
  // Fitzpatrick I…VI as albedo-like base colours (sRGB) for this renderer's light rigs
  SKIN.FITZPATRICK = ['#f0cdb8', '#e0b195', '#c8946f', '#a5704b', '#7a4b30', '#4b2d1d'];
  /** A skin colour: a Fitzpatrick type 1–6 (fractions blend between types) or a hex colour as given. */
  SKIN.tone = function (t) {
    if (typeof t === 'string' && /^#[0-9a-f]{6}$/i.test(t)) return t.toLowerCase();
    const x = clamp(t == null || isNaN(+t) ? 3 : +t, 1, 6) - 1,
      i = Math.min(4, Math.floor(x));
    return mixHex(SKIN.FITZPATRICK[i], SKIN.FITZPATRICK[i + 1], x - i);
  };

  /**
   * The skin material's overrides for mat('skin', …): { tone, age (years, default 30), oil (0…1), freckles (0…1),
   * freckleAt: [[x, y, z, r], …] (object-space spheres where freckles may appear) }.
   */
  SKIN.params = function (o = {}) {
    const age = clamp(o.age == null ? 30 : +o.age, 0, 100),
      a = clamp((age - 20) / 60),
      oil = clamp(o.oil == null ? 0.35 : +o.oil),
      t = SKIN.tone(o.tone == null ? o.color || 3 : o.tone),
      dark = clamp(((typeof o.tone === 'number' ? o.tone : 3) - 1) / 5),
      fz = (o.freckleAt || []).slice(0, 4).map(s => s.slice(0, 4));
    while (fz.length < 4) fz.push([0, 0, 0, 0]);
    return {
      color: o.vertexColors ? '#ffffff' : t,
      roughness: 0.56 + a * 0.08,
      roughVar: 0.28,
      clearcoat: 0.1 + oil * 0.42, // the oily lobe: tight, on top
      clearcoatRoughness: 0.34 - oil * 0.12,
      sheen: 0.32 - a * 0.12, // peach fuzz, fading with age
      sheenColor: '#ffd9c8',
      sheenRoughness: 0.55,
      sss: 0.22, // back-scatter (ears, nostrils against the light)
      sssCol: '#ff4a2a',
      bump: 0, // the skin's relief is the patch's metric micro-normal (pores, fine lines), not the generic noise bump
      scale: 70,
      vary: 0.06,
      patch: 'skin',
      scatter: 0.55 - dark * 0.15, // the wrapped terminator: darker skin scatters less visibly
      pore: 0.9 - a * 0.3,
      wrinkle: 0.15 + a * 0.85,
      mottle: 0.1 + a * 0.12,
      freckle: clamp(o.freckles == null ? 0 : +o.freckles),
      freckleAt: fz,
      freckleCol: mixHex(t, '#5a2d14', 0.55),
    };
  };

  /**
   * Sculpt `paint` parts that colour a face the way blood and thin skin do: redder cheeks, nose and ears, darker lips.
   * at: { cheeks: [x, y, z], nose, ears, lips } (cheeks and ears mirrored). Returns parts for Reel.real.sculpture.
   */
  SKIN.regions = function (skin, at) {
    const red = mixHex(skin, '#c4473a', 0.22),
      lip = mixHex(skin, '#8f3f3a', 0.45),
      out = [];
    if (at.cheeks) out.push({ s: 'ell', at: at.cheeks, r: [0.075, 0.06, 0.05], color: red, paint: 0.55, blend: 0.07, mirror: true });
    if (at.nose) out.push({ s: 'sph', at: at.nose, r: 0.045, color: red, paint: 0.45, blend: 0.04 });
    if (at.ears) out.push({ s: 'ell', at: at.ears, r: [0.04, 0.085, 0.06], color: red, paint: 0.6, blend: 0.04, mirror: true });
    if (at.lips) out.push({ s: 'ell', at: at.lips, r: [0.085, 0.045, 0.05], color: lip, paint: 0.85, blend: 0.012 });
    return out;
  };

  // ── shader patches: mat(kind, { patch: 'skin', … }) ──────────────────────
  // A patch: { define, keys (material options it reads), uniforms(T3, o), apply(fragmentShader, T3) → fragmentShader }.
  PATCH.skin = {
    define: 'R_SKIN',
    keys: ['patch', 'scatter', 'pore', 'wrinkle', 'mottle', 'freckle', 'freckleAt', 'freckleCol'],
    uniforms: (T3, o) => ({
      uScatter: { value: o.scatter == null ? 0.5 : o.scatter },
      uPore: { value: o.pore == null ? 0.8 : o.pore },
      uWrinkle: { value: o.wrinkle == null ? 0.3 : o.wrinkle },
      uMottle: { value: o.mottle == null ? 0.12 : o.mottle },
      uFreckle: { value: o.freckle || 0 },
      uFreckleAt: { value: (o.freckleAt || [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]).map(v => new T3.Vector4(...v)) },
      uFreckleCol: { value: new T3.Color(o.freckleCol || '#6b3a20') },
    }),
    // the curvature a sculpture carries per vertex (Reel.real.sculpt): 0 on a mesh without it
    // and the skin's own point in metres (the object point × the mesh's world scale): a head modelled in face units and a
    // body in metres get pores of the same size
    vertex: vs => 'attribute float curv; varying float vSkinCurv; varying vec3 vSkinP;\n' + vs.replace('#include <begin_vertex>', '#include <begin_vertex>\n vSkinCurv = abs(curv); vSkinP = position * length(modelMatrix[0].xyz);'),
    apply(fs, T3) {
      const target = 'reflectedLight.directDiffuse += irradiance * diffuseBRDF * ( 1.0 - F );',
        chunk = T3.ShaderChunk.lights_physical_pars_fragment;
      const pars = chunk.includes(target)
        ? chunk.replace(
            target,
            `#ifdef R_SKIN
            { // light scattered under the skin: a wrapped terminator per channel, red reaching furthest, wider where it curves
              float nl = dot(geometryNormal, directLight.direction);
              vec3 w = uScatter * vec3(1.0, 0.4, 0.25) * (0.4 + rSkinCurv);
              vec3 wr = clamp((vec3(nl) + w) / (1.0 + w), 0.0, 1.0);
              reflectedLight.directDiffuse += wr * directLight.color * diffuseBRDF * (1.0 - F); }
            #else
            ${target}
            #endif`,
          )
        : chunk;
      return (
        'uniform float uScatter, uPore, uWrinkle, uMottle, uFreckle; uniform vec4 uFreckleAt[4]; uniform vec3 uFreckleCol; float rSkinCurv = 0.0; varying float vSkinCurv; varying vec3 vSkinP;\n' +
        fs
          .replace('#include <lights_physical_pars_fragment>', pars)
          .replace(
            '#include <color_fragment>',
            `#include <color_fragment>
            { // mottling, and freckles inside their spheres; both fade to their mean below a pixel
              vec3 mq = vSkinP * 9.0; float mw = 1.0 - smoothstep(0.013, 0.032, length(fwidth(mq)));
              diffuseColor.rgb *= 1.0 + uMottle * (texture(tNoise, mq).r - 0.5) * 2.0 * mw;
              float fm = 0.0;
              for (int i = 0; i < 4; i++) fm = max(fm, 1.0 - smoothstep(0.35, 1.0, length(vRP - uFreckleAt[i].xyz) / max(uFreckleAt[i].w, 1e-4)));
              vec3 fq = vSkinP * 30.0; float fw = 1.0 - smoothstep(0.013, 0.032, length(fwidth(fq)));
              float fr = smoothstep(0.6, 0.67, texture(tNoise, fq).g) * fm * uFreckle * fw;
              diffuseColor.rgb = mix(diffuseColor.rgb, uFreckleCol * diffuseColor.rgb / max(max(diffuseColor.r, diffuseColor.g), 0.05) * 0.9, fr * 0.7); }`,
          )
          .replace(
            '#include <normal_fragment_maps>',
            `#include <normal_fragment_maps>
            { // curvature for the scatter, then pores and fine lines as a micro-normal, in metres: a pore cell is ≈ 0.4 mm
              // (1 / (24 cells × 105)), a line ≈ 0.5 mm across and 3 mm long. Both fade to flat once a pixel covers a third
              // of a cell: visible in a headshot as a fine grain, gone at a medium shot — never a blotch.
              rSkinCurv = clamp(vSkinCurv / 30.0, 0.0, 1.0);   // the sculpture's mean curvature, per vertex (no screen derivatives: they would show the 2×2 pixel quads)
              vec3 pq = vSkinP * 105.0, wq = vSkinP * vec3(20.0, 125.0, 20.0);
              float pf = 1.0 - smoothstep(0.012, 0.03, length(fwidth(pq))), wf = 1.0 - smoothstep(0.012, 0.03, length(fwidth(wq)));
              float pore = smoothstep(0.6, 0.76, texture(tNoise, pq).g), wr = texture(tNoise, wq).r;
              float hh = -pore * uPore * pf * 0.6 + (wr - 0.5) * uWrinkle * wf * 0.5;
              vec3 sp = -vViewPosition, dp1 = dFdx(sp), dp2 = dFdy(sp); float dhx = dFdx(hh), dhy = dFdy(hh);
              vec3 r1 = cross(dp2, normal), r2 = cross(normal, dp1); float det = dot(dp1, r1);
              normal = normalize(abs(det) * normal - 0.00004 * sign(det) * (dhx * r1 + dhy * r2)); }`,
          )
      );
    },
  };
  // a coat (styles/_hair.js HAIR.coatOver: the realistic renderer puts it on an animal's skin material under a coat
  // groom): the grain of the fur along the comb — streaks of colour and darker roots between them, an anisotropic sheen
  // along the grain, all faded to their mean below a pixel. The strands themselves stand out at the silhouette.
  PATCH.coat = {
    define: 'R_COAT',
    keys: ['patch', 'coatDir', 'coatLen', 'coatGloss'],
    uniforms: (T3, o) => {
      const d = new T3.Vector3(...(o.coatDir || [0, -1, -0.7])).normalize(),
        u = new T3.Vector3().crossVectors(Math.abs(d.y) < 0.9 ? new T3.Vector3(0, 1, 0) : new T3.Vector3(1, 0, 0), d).normalize(),
        v = new T3.Vector3().crossVectors(d, u);
      return { uCoatDir: { value: d }, uCoatU: { value: u }, uCoatV: { value: v }, uCoatLen: { value: o.coatLen || 0.03 }, uCoatGloss: { value: o.coatGloss == null ? 1 : o.coatGloss } };
    },
    vertex: vs => 'uniform vec3 uCoatDir; varying vec3 vCoatT;\n' + vs.replace('#include <begin_vertex>', '#include <begin_vertex>\n vCoatT = normalize(mat3(modelViewMatrix) * uCoatDir);'),
    apply: fs =>
      'uniform vec3 uCoatDir, uCoatU, uCoatV; uniform float uCoatLen, uCoatGloss; varying vec3 vCoatT; float rCoat = 0.5;\n' +
      fs
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          { // streaks: noise in a frame stretched along the comb — fine across (≈ 2 mm), long along (a hair's length)
            float F = 22.0 * sqrt(0.03 / max(uCoatLen, 0.004));
            vec3 cq = vec3(dot(vRP, uCoatU) * F, dot(vRP, uCoatV) * F, dot(vRP, uCoatDir) * F * 0.12);
            float cw = 1.0 - smoothstep(0.015, 0.045, length(fwidth(cq)));
            vec2 cn = texture(tNoise, cq).rg;
            rCoat = mix(0.5, cn.y * 0.75 + cn.x * 0.25, cw);
            diffuseColor.rgb *= mix(0.74, 1.08, rCoat);                     // the roots between the tufts are darker
            vec3 pq = vRP * 2.2; diffuseColor.rgb *= 1.0 + (texture(tNoise, pq).r - 0.5) * 0.18 * (1.0 - smoothstep(0.02, 0.05, length(fwidth(pq)))); }`,
        )
        .replace(
          '#include <lights_fragment_end>',
          `#include <lights_fragment_end>
          { // the sheen of the fur along its grain (Kajiya-Kay), stronger on the tips of the tufts
            vec3 N = normal, T = vCoatT - N * dot(vCoatT, N); T = length(T) > 1e-4 ? normalize(T) : vec3(0.0, -1.0, 0.0);
            vec3 H = normalize(uKeyDir + geometryViewDir); float th = dot(T, H), sh = sqrt(max(0.0, 1.0 - th * th));
            float ndl = clamp(dot(N, uKeyDir) * 0.8 + 0.2, 0.0, 1.0);
            reflectedLight.directSpecular += uKeyCol * mix(diffuseColor.rgb, vec3(1.0), 0.35) * (pow(sh, 28.0) * 0.16 + pow(sh, 6.0) * 0.05) * uCoatGloss * ndl * (0.4 + rCoat); }`,
        ),
  };
  // cloth: a woven micro-normal (a gyroid of threads in object space), faded below a pixel
  PATCH.weave = {
    define: 'R_WEAVE',
    keys: ['patch', 'weave', 'weaveScale'],
    uniforms: (T3, o) => ({ uWeave: { value: o.weave == null ? 1 : o.weave }, uWeaveScale: { value: o.weaveScale || 1400 } }),
    apply: fs =>
      'uniform float uWeave, uWeaveScale;\n' +
      fs.replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        { vec3 wq = vRP * uWeaveScale; float wf = 1.0 - smoothstep(1.4, 3.0, length(fwidth(wq)));
          float hh = (sin(wq.x) * cos(wq.y) + sin(wq.y) * cos(wq.z) + sin(wq.z) * cos(wq.x)) * uWeave * wf;
          vec3 sp = -vViewPosition, dp1 = dFdx(sp), dp2 = dFdy(sp); float dhx = dFdx(hh), dhy = dFdy(hh);
          vec3 r1 = cross(dp2, normal), r2 = cross(normal, dp1); float det = dot(dp1, r1);
          normal = normalize(abs(det) * normal - (0.6 / uWeaveScale) * sign(det) * (dhx * r1 + dhy * r2)); }`,
      ),
  };

  // ── eyes ─────────────────────────────────────────────────────────────────
  const EYES = (REAL.eyes = REAL.eyes || {});
  const texCache = new Map();
  /**
   * The sclera as a texture on the eyeball's sphere (u around the axis of sight, v from the back to the iris): a white
   * that warms toward the corners, and red veins that branch in from the corners and thin out before the limbus.
   */
  EYES.sclera = function (T3, colour, seed, veins = 1) {
    const key = 'sclera:' + colour + seed + ':' + veins;
    if (texCache.has(key)) return texCache.get(key);
    const W = 1024, H = 512, cv = R.makeCanvas(W, H, true), c = cv.getContext('2d'), r = R.rng(seed + 17); // prettier-ignore
    c.fillStyle = colour;
    c.fillRect(0, 0, W, H);
    // the corners (u ≈ 0, 0.5, 1 are the sides of the eye) are pinker; the back is greyer
    for (const u of [0, 0.5, 1]) {
      const g = c.createRadialGradient(u * W, H * 0.25, 10, u * W, H * 0.25, W * 0.32);
      g.addColorStop(0, 'rgba(214,120,110,0.38)');
      g.addColorStop(1, 'rgba(214,120,110,0)');
      c.fillStyle = g;
      c.fillRect(0, 0, W, H);
    }
    const back = c.createLinearGradient(0, H, 0, 0);
    back.addColorStop(0, 'rgba(120,110,100,0.35)');
    back.addColorStop(0.6, 'rgba(120,110,100,0)');
    c.fillStyle = back;
    c.fillRect(0, 0, W, H);
    // veins: from the back toward the iris (v = 0 at the back pole, the top row is the iris's edge)
    c.lineCap = 'round';
    const vein = (x, y, w, a, depth) => {
      let px = x, py = y, dir = -Math.PI / 2 + (r() - 0.5) * 0.6; // prettier-ignore
      const n = 10 + Math.floor(r() * 12);
      for (let i = 0; i < n && py > H * 0.04; i++) {
        dir += (r() - 0.5) * 0.7;
        dir = Math.max(-Math.PI * 0.95, Math.min(-Math.PI * 0.05, dir));
        const nx = px + Math.cos(dir) * 14, ny = py + Math.sin(dir) * 14, k = 1 - i / n; // prettier-ignore
        c.strokeStyle = `rgba(178,38,34,${a * (0.35 + 0.65 * k) * (0.3 + 0.7 * (py / H))})`;
        c.lineWidth = w * (0.4 + 0.6 * k);
        for (const dx of [0, W, -W]) {
          c.beginPath();
          c.moveTo(px + dx, py);
          c.lineTo(nx + dx, ny);
          c.stroke();
        }
        if (depth < 2 && r() < 0.18) vein(nx, ny, w * 0.6, a * 0.8, depth + 1);
        px = nx;
        py = ny;
      }
    };
    for (let i = 0; i < 70 * veins; i++) {
      // most of them from the corners
      const u = r() < 0.75 ? (Math.floor(r() * 3) * 0.5 + (r() - 0.5) * 0.22 + 1) % 1 : r();
      vein(u * W, H * (0.45 + r() * 0.5), 1 + r() * 2.2, 0.25 + r() * 0.4, 0);
    }
    const t = new T3.CanvasTexture(cv);
    t.colorSpace = T3.SRGBColorSpace;
    t.wrapS = T3.RepeatWrapping;
    t.name = key;
    texCache.set(key, t);
    return t;
  };
  /**
   * The iris seen through the cornea: its texture slides against the limbus with the view (refraction as parallax),
   * and a caustic — the cornea focusing the key — lights the side of the iris opposite the light.
   * Returns the material; set .userData.view / .userData.light (vectors in the eye's own space) each frame.
   */
  EYES.iris = function (T3, tex, o = {}) {
    const u = { uView: { value: new T3.Vector3(0, 0, 1) }, uLight: { value: new T3.Vector3(0, 0, 1) }, uDepth: { value: o.depth == null ? 0.06 : o.depth }, uCaustic: { value: o.caustic == null ? 0.9 : o.caustic } };
    const m = new T3.MeshStandardMaterial({ map: tex, roughness: 0.55, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: o.lit == null ? 0.12 : o.lit });
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, u);
      sh.fragmentShader =
        'uniform vec3 uView, uLight; uniform float uDepth, uCaustic; vec2 rIrisUv;\n' +
        sh.fragmentShader
          .replace(
            '#include <map_fragment>',
            `rIrisUv = vMapUv - uView.xy / max(uView.z, 0.3) * uDepth;
            { vec2 d = rIrisUv - 0.5; float l = length(d); if (l > 0.5) rIrisUv = 0.5 + d / l * 0.5; }
            diffuseColor *= texture2D(map, rIrisUv);`,
          )
          .replace(
            '#include <emissivemap_fragment>',
            `totalEmissiveRadiance *= texture2D(emissiveMap, rIrisUv).rgb;
            { vec2 c = vMapUv - 0.5; float rr = length(c) * 2.0;
              float cau = smoothstep(0.2, 0.9, dot(c / max(rr * 0.5, 1e-4), -normalize(uLight.xy + vec2(1e-4)))) * smoothstep(0.3, 0.55, rr) * (1.0 - smoothstep(0.82, 0.98, rr));
              totalEmissiveRadiance += diffuseColor.rgb * cau * uCaustic * clamp(uLight.z + 0.3, 0.0, 1.0) * length(uLight.xy); }`,
          );
    };
    m.customProgramCacheKey = () => 'reely-iris';
    m.userData.view = u.uView.value;
    m.userData.light = u.uLight.value;
    m.userData.depth = u.uDepth;
    return m;
  };
})(typeof window !== 'undefined' ? window.Reel : globalThis.Reel);
