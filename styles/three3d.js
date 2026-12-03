/*!
 * styles/three3d.js — 3D motion-graphics stage (Three.js, embedded, no network)
 * ─────────────────────────────────────────────────────────────────────────────
 *   look      physically based materials lit by a hemisphere + shadow-casting
 *             key + rim rig, image-based reflections from a procedural studio
 *             environment, ACES Filmic tone mapping, soft PCF shadows.
 *   post      scene → HDR multisampled target (colour + depth) →
 *             bokeh depth of field (golden-angle disc, depth-aware) →
 *             bloom (bright-pass, three blurred mips) →
 *             composite: chromatic fringe, vignette, tone map, sRGB, grain.
 *   motion    everything is a pure function of scene time: the eased camera
 *             rig (orbit / dolly / crane keyframes), floating props, and GPU
 *             particles whose positions are computed in the vertex shader.
 *   geometry  procedural only; props carry three levels of detail (THREE.LOD).
 *   2D        titles, captions and S.paint overlays are drawn on top by the
 *             engine, so one scene file works here and in the 2D styles.
 * Character: Orbi, a hovering robot (lives inside the 3D stage).
 *
 * Scene files may steer the stage:
 *   stage: { cam:   [{ t, orbit, dolly, crane, look:[x,y,z], fov, focus, ease }, …],
 *            props: [{ type, at:[x,y,z], size, color, float, spin, rough, metal, glow }, …],
 *            actor: { at:[x,y,z], scale } | false, particles: 0..1 }
 * Without it a seeded set and a camera move suited to the beat are generated.
 */
(function (R) {
  'use strict';
  const { W, H, PI, TAU, clamp, lerp, ease, E, prog, rng, seedOf, noise, sprite, makeCanvas, grad, rgba, shapes, trace, spline, bbox } = R;
  let T3 = null,
    G = null; // THREE namespace + GL state, created in init()

  const PAL = {
    ink: '#ffffff',
    paper: '#11131f',
    white: '#ffffff',
    accent: '#ff6b4a',
    coral: '#ff6b4a',
    sun: '#ffc93c',
    mint: '#3ddc97',
    sky: '#4cc9f0',
    violet: '#9b5de5',
    pink: '#ff8fab',
  };
  PAL.list = [PAL.coral, PAL.sky, PAL.sun, PAL.mint, PAL.violet, PAL.pink];
  // prettier-ignore
  const MOODS = {
    day:   { zen: '#3f97f5', hor: '#dcefff', ground: '#c9d6ea', fog: '#d6e9fb', key: '#fff0d4', keyI: 3.1, hemi: ['#d2e9ff', '#8f9bb0'], hemiI: 1.0, sun: [5, 9, 6], exp: 0.82, part: '#ffffff', bloom: 0.75 },
    warm:  { zen: '#ff8f52', hor: '#ffe6bf', ground: '#e9cba8', fog: '#ffdcb4', key: '#ffd096', keyI: 3.4, hemi: ['#ffdcb6', '#96786a'], hemiI: 0.95, sun: [-7, 4.6, 4], exp: 0.9, part: '#fff0c8', bloom: 0.95 },
    cool:  { zen: '#1f8f96', hor: '#d3f4ee', ground: '#bfe0de', fog: '#cdeeea', key: '#f1fffb', keyI: 3.0, hemi: ['#c9f3ee', '#7f9a9c'], hemiI: 1.0, sun: [4, 9, -3], exp: 0.84, part: '#e9fffb', bloom: 0.75 },
    night: { zen: '#060920', hor: '#252c6c', ground: '#1b2048', fog: '#161b44', key: '#a3b8ff', keyI: 2.3, hemi: ['#3d4ea8', '#0b0d1f'], hemiI: 0.75, sun: [-5, 8, 3], exp: 1.0, part: '#9ad7ff', bloom: 1.3 },
    soft:  { zen: '#f39ac4', hor: '#f6e9ff', ground: '#e6cde0', fog: '#f4dff0', key: '#fff3f8', keyI: 3.0, hemi: ['#f8dcee', '#a591b0'], hemiI: 1.0, sun: [3, 8, 7], exp: 0.86, part: '#ffffff', bloom: 0.85 },
    vivid: { zen: '#ff4f9a', hor: '#ffd97a', ground: '#ffd1a1', fog: '#ffc99a', key: '#fff0c0', keyI: 3.5, hemi: ['#ffc2a0', '#a05a78'], hemiI: 1.0, sun: [-6, 5.5, 5], exp: 1.0, part: '#fff2b0', bloom: 1.05 },
  };
  if (R.palette) {
    // //@palette — sky, fog, ground and the cast take the video's colours; the lighting rig stays as it is
    const p = R.palette,
      c = p.colors,
      mx = (a, b, k) => R.hex(R.mix(a, b, k));
    Object.assign(PAL, { accent: p.accent, coral: c[0], sky: c[1], sun: c[2], mint: c[3], violet: c[4], pink: c[5] });
    PAL.list = c.slice();
    for (const k in MOODS) {
      const [top, bot] = p.moods[k],
        h = p.hues[k];
      Object.assign(
        MOODS[k],
        R.lum(top) < 0.5
          ? {
              zen: mx(top, '#000000', 0.45),
              hor: mx(top, h, 0.35),
              ground: mx(top, p.ink, 0.2),
              fog: mx(top, p.ink, 0.35),
              hemi: [mx(top, p.white, 0.3), mx(p.ink, '#000000', 0.4)],
            }
          : {
              zen: mx(top, h, 0.5),
              hor: mx(bot, p.white, 0.5),
              ground: mx(bot, p.ink, 0.1),
              fog: mx(bot, p.white, 0.3),
              hemi: [mx(top, p.white, 0.45), mx(bot, p.ink, 0.4)],
            },
      );
    }
  }
  const cur = { M: MOODS.day };

  // ── shaders ──────────────────────────────────────────────────────────────
  const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
  const FRAG = {
    // Depth of field: golden-angle disc whose radius follows the circle of confusion.
    dof: `uniform sampler2D tColor; uniform sampler2D tDepth; uniform vec2 uTexel; uniform float uNear, uFar, uFocus, uAperture, uMaxBlur; varying vec2 vUv;
      float dist(vec2 uv){ float z = texture2D(tDepth, uv).x * 2.0 - 1.0; return (2.0 * uNear * uFar) / (uFar + uNear - z * (uFar - uNear)); }
      float coc(float d){ return clamp(abs(d - uFocus) / uFocus * uAperture, 0.0, 1.0); }
      void main(){ float c0 = coc(dist(vUv)); vec3 acc = texture2D(tColor, vUv).rgb; float ws = 1.0;
        for (int i = 1; i < 30; i++){ float fi = float(i); vec2 o = vec2(cos(fi * 2.39996), sin(fi * 2.39996)) * sqrt(fi / 30.0) * c0 * uMaxBlur * uTexel;
          float cs = coc(dist(vUv + o)); float w = max(cs, 0.12);                 // in-focus neighbours barely leak into the blur
          acc += texture2D(tColor, vUv + o).rgb * w; ws += w; }
        gl_FragColor = vec4(acc / ws, c0); }`,
    // Bright-pass with a soft knee, 4-tap downsample.
    bright: `uniform sampler2D tColor; uniform vec2 uTexel; uniform float uThreshold; varying vec2 vUv;
      void main(){ vec3 c = (texture2D(tColor, vUv + uTexel * vec2(-1.0, -1.0)).rgb + texture2D(tColor, vUv + uTexel * vec2(1.0, -1.0)).rgb + texture2D(tColor, vUv + uTexel * vec2(-1.0, 1.0)).rgb + texture2D(tColor, vUv + uTexel * vec2(1.0, 1.0)).rgb) * 0.25;
        float l = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(c * smoothstep(uThreshold, uThreshold + 0.6, l), 1.0); }`,
    // 9-tap separable Gaussian.
    blur: `uniform sampler2D tColor; uniform vec2 uDir; varying vec2 vUv;
      void main(){ vec3 c = texture2D(tColor, vUv).rgb * 0.2270270270;
        c += (texture2D(tColor, vUv + uDir * 1.3846153846).rgb + texture2D(tColor, vUv - uDir * 1.3846153846).rgb) * 0.3162162162;
        c += (texture2D(tColor, vUv + uDir * 3.2307692308).rgb + texture2D(tColor, vUv - uDir * 3.2307692308).rgb) * 0.0702702703;
        gl_FragColor = vec4(c, 1.0); }`,
    // Composite → ACES Filmic → sRGB → grain.
    final: `uniform sampler2D tColor; uniform sampler2D tDof; uniform sampler2D tB1; uniform sampler2D tB2; uniform sampler2D tB3; uniform float uBloom, uVignette, uGrain, uSeed, uFringe; varying vec2 vUv;
      float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      void main(){ vec2 cc = vUv - 0.5; float r2 = dot(cc, cc); vec2 f = cc * r2 * uFringe;
        vec3 sharp = vec3(texture2D(tColor, vUv + f).r, texture2D(tColor, vUv).g, texture2D(tColor, vUv - f).b);
        vec4 d = texture2D(tDof, vUv); vec3 col = mix(sharp, d.rgb, smoothstep(0.03, 0.3, d.a));
        col += (texture2D(tB1, vUv).rgb * 0.5 + texture2D(tB2, vUv).rgb * 0.38 + texture2D(tB3, vUv).rgb * 0.32) * uBloom;
        col *= 1.0 - uVignette * smoothstep(0.18, 0.62, r2 * 1.9);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor.rgb += (hash(gl_FragCoord.xy + uSeed) - 0.5) * uGrain; }`,
    sky: `uniform vec3 uZen; uniform vec3 uHor; uniform vec3 uSun; uniform vec3 uSunCol; varying vec3 vDir;
      void main(){ vec3 d = normalize(vDir); float h = clamp(d.y, -0.2, 1.0); vec3 c = mix(uHor, uZen, pow(smoothstep(-0.05, 0.9, h), 0.75));
        float s = max(dot(d, normalize(uSun)), 0.0); c += uSunCol * (pow(s, 240.0) * 6.0 + pow(s, 12.0) * 0.35); gl_FragColor = vec4(c, 1.0); }`,
    // GPU particles: position is a pure function of the per-particle seed and uTime.
    pv: `attribute vec4 aSeed; uniform float uTime, uSize; varying float vA;
      void main(){ vec3 p = position;
        p.x += sin(uTime * (0.2 + aSeed.x * 0.3) + aSeed.y * 6.2832) * (0.3 + aSeed.z * 0.9);
        p.y = mod(p.y + uTime * (0.1 + aSeed.w * 0.22), 9.0);
        p.z += cos(uTime * (0.15 + aSeed.z * 0.25) + aSeed.w * 6.2832) * 0.6;
        vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = uSize * (0.35 + aSeed.x) / -mv.z;
        vA = (0.3 + 0.7 * abs(sin(uTime * (0.8 + aSeed.y * 2.0) + aSeed.z * 6.2832))) * smoothstep(0.0, 1.0, p.y) * smoothstep(9.0, 7.5, p.y); }`,
    pf: `uniform vec3 uColor; varying float vA; void main(){ float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.0, d); gl_FragColor = vec4(uColor * 2.6, a * a * vA); }`,
  };

  // ── procedural geometry with levels of detail ────────────────────────────
  const geoCache = new Map(),
    matCache = new Map();
  function roundedBox(s, r, seg) {
    const sh = new T3.Shape(),
      h = s / 2 - r;
    sh.moveTo(-h, -h - r);
    sh.lineTo(h, -h - r);
    sh.absarc(h, -h, r, -PI / 2, 0, false);
    sh.lineTo(h + r, h);
    sh.absarc(h, h, r, 0, PI / 2, false);
    sh.lineTo(-h, h + r);
    sh.absarc(-h, h, r, PI / 2, PI, false);
    sh.lineTo(-h - r, -h);
    sh.absarc(-h, -h, r, PI, PI * 1.5, false);
    const g = new T3.ExtrudeGeometry(sh, {
      depth: s - 2 * r,
      bevelEnabled: true,
      bevelThickness: r,
      bevelSize: r,
      bevelOffset: -r,
      bevelSegments: seg,
      curveSegments: seg,
    });
    g.center();
    return g;
  }
  const MAKE = {
    sphere: q => new T3.SphereGeometry(1, Math.round(64 * q), Math.round(40 * q)),
    ico: q => new T3.IcosahedronGeometry(1, q > 0.7 ? 1 : 0),
    torus: q => new T3.TorusGeometry(0.8, 0.3, Math.round(28 * q), Math.round(80 * q)),
    ring: q => new T3.TorusGeometry(1.2, 0.07, Math.round(14 * q) + 4, Math.round(110 * q)),
    cone: q => new T3.ConeGeometry(0.8, 1.7, Math.round(64 * q)),
    pillar: q => new T3.CylinderGeometry(0.5, 0.5, 3.2, Math.round(56 * q)),
    capsule: q => new T3.CapsuleGeometry(0.5, 1.1, Math.round(10 * q) + 2, Math.round(36 * q)),
    box: q => roundedBox(1.5, 0.2, Math.max(1, Math.round(6 * q))),
  };
  const geo = (type, q) => {
    const k = type + q;
    let g = geoCache.get(k);
    if (!g) geoCache.set(k, (g = (MAKE[type] || MAKE.sphere)(q)));
    return g;
  };
  function mat(color, rough = 0.42, metal = 0, glow = 0) {
    const k = [color, rough, metal, glow].join();
    let m = matCache.get(k);
    if (!m)
      matCache.set(
        k,
        (m = new T3.MeshStandardMaterial({ color, roughness: rough, metalness: metal, emissive: glow ? color : '#000000', emissiveIntensity: glow })),
      );
    return m;
  }
  /** A prop with three levels of detail; the renderer picks one by camera distance. */
  function lod(type, material) {
    const o = new T3.LOD();
    [
      [0, 1],
      [15, 0.5],
      [30, 0.25],
    ].forEach(([d, q]) => {
      const m = new T3.Mesh(geo(type, q), material);
      m.castShadow = m.receiveShadow = true;
      o.addLevel(m, d);
    });
    return o;
  }

  // ── Orbi ─────────────────────────────────────────────────────────────────
  const POSES = R.POSES,
    RIGGEO = { sx: 60, sy: 0, upper: 50, lower: 50 };
  function buildOrbi() {
    const shell = new T3.MeshPhysicalMaterial({ color: '#f3f5fa', roughness: 0.28, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.12 }),
      dark = new T3.MeshPhysicalMaterial({ color: '#12142a', roughness: 0.12, metalness: 0.4, clearcoat: 1 });
    const lit = c => new T3.MeshStandardMaterial({ color: '#000000', emissive: c, emissiveIntensity: 1.9, roughness: 0.4 }),
      accent = new T3.MeshStandardMaterial({ color: PAL.coral, roughness: 0.35 });
    const mesh = (g, m, x = 0, y = 0, z = 0) => {
      const o = new T3.Mesh(g, m);
      o.position.set(x, y, z);
      o.castShadow = true;
      o.receiveShadow = true;
      return o;
    };
    const root = new T3.Group(),
      body = new T3.Group();
    root.add(body);
    body.add(mesh(new T3.CapsuleGeometry(0.44, 0.34, 12, 40), shell, 0, 0.62, 0));
    const chest = mesh(new T3.CircleGeometry(0.13, 32), lit(PAL.coral), 0, 0.7, 0.438);
    body.add(chest);
    const belt = mesh(new T3.TorusGeometry(0.4, 0.045, 12, 48), accent, 0, 0.34, 0);
    belt.rotation.x = PI / 2;
    body.add(belt);
    const jet = mesh(new T3.ConeGeometry(0.2, 0.3, 32, 1, true), lit('#7fd7ff'), 0, 0.02, 0);
    jet.rotation.x = PI;
    jet.castShadow = false;
    body.add(jet);
    const head = new T3.Group();
    head.position.y = 1.5;
    body.add(head);
    const skull = mesh(new T3.SphereGeometry(0.56, 56, 40), shell);
    skull.scale.set(1.08, 0.92, 1);
    head.add(skull);
    const visor = mesh(new T3.SphereGeometry(0.47, 48, 32), dark, 0, -0.02, 0.2);
    visor.scale.set(1.02, 0.68, 0.78);
    head.add(visor);
    const eyes = [-1, 1].map(s => {
      const e = mesh(new T3.SphereGeometry(0.085, 24, 16), lit('#7fe9ff'), s * 0.19, 0.02, 0.56);
      e.scale.z = 0.4;
      e.castShadow = false;
      head.add(e);
      return e;
    });
    const mouth = mesh(new T3.TorusGeometry(0.1, 0.018, 8, 32, PI), lit('#7fe9ff'), 0, -0.14, 0.555);
    mouth.castShadow = false;
    head.add(mouth);
    for (const s of [-1, 1]) {
      const ear = mesh(new T3.CylinderGeometry(0.11, 0.11, 0.1, 28), accent, s * 0.6, 0, 0);
      ear.rotation.z = PI / 2;
      head.add(ear);
    }
    const ant = new T3.Group();
    ant.position.y = 0.5;
    head.add(ant);
    ant.add(mesh(new T3.CylinderGeometry(0.018, 0.018, 0.34, 10), dark, 0, 0.17, 0));
    const tip = mesh(new T3.SphereGeometry(0.07, 20, 14), lit(PAL.sun), 0, 0.37, 0);
    ant.add(tip);
    const arms = [-1, 1].map(s => {
      const sh = new T3.Group();
      sh.position.set(s * 0.52, 0.98, 0);
      body.add(sh);
      sh.add(mesh(new T3.SphereGeometry(0.11, 20, 14), accent));
      sh.add(mesh(new T3.CapsuleGeometry(0.075, 0.3, 6, 16), shell, 0, -0.22, 0));
      const el = new T3.Group();
      el.position.y = -0.44;
      sh.add(el);
      el.add(mesh(new T3.CapsuleGeometry(0.068, 0.26, 6, 16), shell, 0, -0.19, 0));
      el.add(mesh(new T3.SphereGeometry(0.115, 20, 14), dark, 0, -0.42, 0));
      return { sh, el, s };
    });
    return { root, body, head, eyes, mouth, ant, tip, chest, arms, jet };
  }
  /** Drive the rig from the shared pose vocabulary. */
  function poseOrbi(o, pose, t) {
    const g = R.rig(POSES, pose, t, RIGGEO),
      p = g.p,
      hover = 0.34 + Math.sin(t * 2.1) * 0.07;
    o.root.position.y = hover + g.lift / 110;
    o.body.rotation.z = -g.tilt * 1.6;
    o.body.rotation.y = p.lookX * 0.4 + Math.sin(t * 0.7) * 0.06;
    o.body.scale.set(1 + g.squash, 1 - g.squash, 1 + g.squash);
    o.head.rotation.set(p.lookY * 0.3, p.lookX * 0.35, -g.tilt * 0.8);
    o.ant.rotation.z = -g.sway * 1.6;
    o.tip.material.emissiveIntensity = 2.4 + 1.6 * Math.sin(t * 6);
    o.chest.material.emissiveIntensity = 2.2 + 1.2 * Math.sin(t * 3.1);
    o.jet.scale.y = 1 + 0.25 * Math.sin(t * 23);
    const es = g.eyes === 'closed' ? [1.2, 0.12] : g.eyes === 'happy' ? [1.2, 0.34] : g.eyes === 'wide' ? [1.4, 1.5] : [1, 1.15];
    o.eyes.forEach(e => {
      e.scale.x = es[0];
      e.scale.y = es[1];
    });
    const m = o.mouth; // one torus arc, reshaped per mouth
    if (p.mouth === 'smile') {
      m.rotation.z = PI;
      m.scale.set(1, 0.75, 1);
    } else if (p.mouth === 'flat') {
      m.rotation.z = PI;
      m.scale.set(0.8, 0.06, 1);
    } else if (p.mouth === 'o') {
      m.rotation.z = 0;
      m.scale.set(0.5, 0.9, 1);
    } else {
      m.rotation.z = PI;
      m.scale.set(p.mouth === 'grin' ? 1.5 : 1.1, 1.25, 1);
    }
    o.arms.forEach((a, i) => {
      const ang = i ? p.aR : p.aL,
        wave = i ? p.wave * Math.sin(t * 9) * 0.42 : 0;
      a.sh.rotation.z = a.s * (ang[0] + Math.sin(t * 1.9 + a.s) * 0.03);
      a.el.rotation.z = a.s * (ang[1] + wave);
      a.sh.rotation.x = -0.12;
    });
  }

  // ── renderer, lights, post chain ─────────────────────────────────────────
  function init() {
    T3 = window.THREE;
    if (!T3) throw new Error('three3d style needs THREE (build.py inlines vendor/three.min.js)');
    const canvas = makeCanvas(W, H, true),
      renderer = new T3.WebGLRenderer({ canvas, antialias: false, alpha: true, premultipliedAlpha: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(1);
    renderer.setSize(W, H, false);
    renderer.toneMapping = T3.ACESFilmicToneMapping;
    renderer.outputColorSpace = T3.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T3.PCFShadowMap; // r18x: PCF is the soft, radius-filtered path (PCFSoft was folded into it)
    // This is a GPU style. A software renderer (SwiftShader, llvmpipe) shades every pixel on the CPU, and the full
    // chain then costs seconds per frame — so on one the stage is drawn in "draft": half resolution, no
    // multisampling, about four times faster. ?stage3d=full or ?stage3d=draft forces either tier.
    const gl = renderer.getContext(),
      dbg = gl.getExtension('WEBGL_debug_renderer_info'),
      gpuName = String(dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)),
      asked = (/[?#&]stage3d=(full|draft)\b/.exec(window.location.search + window.location.hash) || [])[1],
      tier = asked || (/swiftshader|llvmpipe|softpipe|software/i.test(gpuName) ? 'draft' : 'full');
    Object.assign(R.styles.three3d, { tier, renderer: gpuName }); // record.py and sheet.py report these
    const scene = new T3.Scene(),
      camera = new T3.PerspectiveCamera(34, W / H, 0.3, 120);
    scene.fog = new T3.Fog('#ffffff', 16, 62);
    // image-based light from a procedural studio: gradient dome + three soft boxes
    const pm = new T3.PMREMGenerator(renderer),
      studio = new T3.Scene(),
      sb = (c, i, x, y, z, sx, sy) => {
        const m = new T3.Mesh(
          new T3.PlaneGeometry(sx, sy),
          new T3.MeshBasicMaterial({ color: new T3.Color(c).multiplyScalar(i), side: T3.DoubleSide }),
        );
        m.position.set(x, y, z);
        m.lookAt(0, 0, 0);
        studio.add(m);
      };
    studio.add(new T3.Mesh(new T3.SphereGeometry(30, 32, 16), new T3.MeshBasicMaterial({ color: '#8f97a8', side: T3.BackSide })));
    sb('#ffffff', 9, 6, 9, 6, 9, 6);
    sb('#cfe3ff', 4, -9, 4, 2, 6, 9);
    sb('#ffe6c8', 3, 0, 3, -10, 10, 5);
    scene.environment = pm.fromScene(studio, 0.03).texture;
    scene.environmentIntensity = 0.55;
    pm.dispose();
    const sky = new T3.Mesh(
      new T3.SphereGeometry(90, 32, 16),
      new T3.ShaderMaterial({
        side: T3.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: {
          uZen: { value: new T3.Color() },
          uHor: { value: new T3.Color() },
          uSun: { value: new T3.Vector3(1, 1, 1) },
          uSunCol: { value: new T3.Color() },
        },
        vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: FRAG.sky,
      }),
    );
    scene.add(sky);
    const hemi = new T3.HemisphereLight('#ffffff', '#888888', 1),
      key = new T3.DirectionalLight('#ffffff', 3),
      rim = new T3.DirectionalLight('#ffffff', 1.2);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.radius = 4.5;
    key.shadow.bias = -0.0005;
    key.shadow.normalBias = 0.03;
    Object.assign(key.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 0.5, far: 42 });
    key.shadow.camera.updateProjectionMatrix();
    scene.add(hemi, key, key.target, rim);
    const ground = new T3.Mesh(new T3.CircleGeometry(70, 96), new T3.MeshStandardMaterial({ color: '#ffffff', roughness: 0.92 }));
    ground.rotation.x = -PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);
    const orbi = buildOrbi();
    scene.add(orbi.root);
    // GPU particles
    const N = 1400,
      pos = new Float32Array(N * 3),
      seed = new Float32Array(N * 4),
      r = rng(4242);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = r.range(-11, 11);
      pos[i * 3 + 1] = r.range(0, 9);
      pos[i * 3 + 2] = r.range(-16, 6);
      for (let k = 0; k < 4; k++) seed[i * 4 + k] = r();
    }
    const pg = new T3.BufferGeometry();
    pg.setAttribute('position', new T3.BufferAttribute(pos, 3));
    pg.setAttribute('aSeed', new T3.BufferAttribute(seed, 4));
    const motes = new T3.Points(
      pg,
      new T3.ShaderMaterial({
        uniforms: { uTime: { value: 0 }, uSize: { value: 150 }, uColor: { value: new T3.Color('#fff') } },
        vertexShader: FRAG.pv,
        fragmentShader: FRAG.pf,
        transparent: true,
        depthWrite: false,
        blending: T3.AdditiveBlending,
      }),
    );
    motes.frustumCulled = false;
    scene.add(motes);
    // post chain
    const rt = (w, h, o) =>
      new T3.WebGLRenderTarget(
        w,
        h,
        Object.assign({ type: T3.HalfFloatType, minFilter: T3.LinearFilter, magFilter: T3.LinearFilter, depthBuffer: false }, o),
      );
    const tri = new T3.BufferGeometry();
    tri.setAttribute('position', new T3.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    tri.setAttribute('uv', new T3.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
    const quad = new T3.Mesh(tri),
      qs = new T3.Scene(),
      qc = new T3.OrthographicCamera(-1, 1, 1, -1, 0, 1),
      sm = (frag, u) => new T3.ShaderMaterial({ uniforms: u, vertexShader: VERT, fragmentShader: frag, depthTest: false, depthWrite: false });
    quad.frustumCulled = false;
    qs.add(quad);
    const U = v => ({ value: v });
    G = {
      canvas,
      renderer,
      scene,
      camera,
      sky,
      hemi,
      key,
      rim,
      ground,
      orbi,
      motes,
      quad,
      qs,
      qc,
      sets: [],
      tier,
      w: 0,
      h: 0,
      mDof: sm(FRAG.dof, {
        tColor: U(null),
        tDepth: U(null),
        uTexel: U(new T3.Vector2()),
        uNear: U(0.3),
        uFar: U(120),
        uFocus: U(9),
        uAperture: U(0.9),
        uMaxBlur: U(16),
      }),
      mBright: sm(FRAG.bright, { tColor: U(null), uTexel: U(new T3.Vector2()), uThreshold: U(1.0) }),
      mBlur: sm(FRAG.blur, { tColor: U(null), uDir: U(new T3.Vector2()) }),
      mFinal: sm(FRAG.final, {
        tColor: U(null),
        tDof: U(null),
        tB1: U(null),
        tB2: U(null),
        tB3: U(null),
        uBloom: U(0.8),
        uVignette: U(0.42),
        uGrain: U(0.022),
        uSeed: U(0),
        uFringe: U(0.012),
      }),
      rt,
    };
    // the character alone, for S.char(): its own tiny scene, lit the same way
    const solo = new T3.Scene(),
      o2 = buildOrbi(),
      l2 = new T3.DirectionalLight('#ffffff', 3);
    solo.environment = scene.environment;
    solo.environmentIntensity = 0.7;
    l2.position.set(3, 6, 6);
    solo.add(o2.root, l2, new T3.HemisphereLight('#ffffff', '#8890a0', 1.2));
    G.solo = { scene: solo, orbi: o2, cam: new T3.PerspectiveCamera(30, 1, 0.3, 50) };
    resize(W, H);
  }
  function resize(w, h) {
    if (!G) return;
    if (G.tier === 'draft') {
      const k = Math.max(0.5, Math.min(1, (W * 0.42) / w)); // half the frame — but no smaller still when the live governor has already shrunk it
      w = Math.round(w * k);
      h = Math.round(h * k);
    }
    if (G.w === w && G.h === h) return;
    G.w = w;
    G.h = h;
    G.renderer.setSize(w, h, false);
    for (const k of ['main', 'dof', 'b1', 'b1b', 'b2', 'b2b', 'b3', 'b3b']) if (G[k]) G[k].dispose();
    G.main = G.rt(w, h, { samples: G.tier === 'draft' ? 0 : 4, depthBuffer: true, depthTexture: new T3.DepthTexture(w, h) });
    const q = d => [Math.max(2, Math.round(w / d)), Math.max(2, Math.round(h / d))];
    G.dof = G.rt(...q(2));
    G.b1 = G.rt(...q(4));
    G.b1b = G.rt(...q(4));
    G.b2 = G.rt(...q(8));
    G.b2b = G.rt(...q(8));
    G.b3 = G.rt(...q(16));
    G.b3b = G.rt(...q(16));
  }
  function pass(material, target) {
    G.quad.material = material;
    G.renderer.setRenderTarget(target);
    G.renderer.render(G.qs, G.qc);
  }

  // ── per-scene sets and camera rigs ───────────────────────────────────────
  const SETCOLORS = [PAL.coral, PAL.sun, PAL.mint, PAL.sky, PAL.violet, PAL.pink, '#f3f5fa'];
  /** Build (once) the prop group for a scene: declared props, or a seeded arrangement. */
  function setFor(S) {
    if (G.sets[S.i]) return G.sets[S.i];
    const grp = new T3.Group(),
      r = S.rng('set3d'),
      st = S.def.stage || {},
      list = [];
    let props = st.props;
    if (!props) {
      props = [];
      const types = ['sphere', 'box', 'torus', 'cone', 'ico', 'capsule', 'ring'];
      for (let i = 0; i < 7; i++) {
        const side = i % 2 ? 1 : -1,
          d = r.range(2.3, 5.2);
        props.push({
          type: r.pick(types),
          at: [side * d, r.range(0.7, 3.4), r.range(-3.5, 1.6)],
          size: r.range(0.4, 0.85),
          color: r.pick(SETCOLORS),
          float: r.range(0.12, 0.35),
          spin: r.range(-0.7, 0.7),
          rough: r.range(0.18, 0.6),
          metal: r() < 0.25 ? 0.9 : 0,
        });
      }
      for (let i = 0; i < 5; i++)
        props.push({
          type: r.pick(['sphere', 'pillar', 'torus', 'box']),
          at: [r.range(-9, 9), r.range(1.6, 5.5), r.range(-17, -7)],
          size: r.range(1.3, 2.6),
          color: r.pick(SETCOLORS),
          float: r.range(0.1, 0.3),
          spin: r.range(-0.25, 0.25),
          rough: 0.5,
        });
      props.push({ type: 'ring', at: [0, 0.07, 0], size: 1.15, color: '#ffffff', spin: 0.3, flat: true, rough: 0.3, glow: 1.4 }); // a lit ring on the floor marks the actor's spot
    }
    for (const p of props) {
      const o = lod(p.type, mat(p.color || PAL.coral, p.rough == null ? 0.42 : p.rough, p.metal || 0, p.glow || 0));
      o.scale.setScalar(p.size || 1);
      o.position.fromArray(p.at);
      grp.add(o);
      list.push({ o, at: p.at, fl: p.float || 0, sp: p.spin || 0, ph: r() * TAU, flat: !!p.flat, tilt: [r.range(-0.5, 0.5), r.range(-0.5, 0.5)] });
    }
    // instanced pebbles scattered over the floor: one draw call
    const n = 150,
      inst = new T3.InstancedMesh(geo('ico', 0.25), mat('#ffffff', 0.7), n),
      m4 = new T3.Matrix4(),
      qt = new T3.Quaternion(),
      eu = new T3.Euler(),
      v = new T3.Vector3(),
      sc = new T3.Vector3(),
      col = new T3.Color();
    for (let i = 0; i < n; i++) {
      const a = r() * TAU,
        d = r.range(1.6, 20),
        s = r.range(0.05, 0.22);
      v.set(Math.cos(a) * d, s * 0.5, Math.sin(a) * d - 3);
      eu.set(r() * TAU, r() * TAU, r() * TAU);
      qt.setFromEuler(eu);
      sc.setScalar(s);
      inst.setMatrixAt(i, m4.compose(v, qt, sc));
      inst.setColorAt(i, col.set(r.pick(SETCOLORS)));
    }
    inst.castShadow = inst.receiveShadow = true;
    grp.add(inst);
    grp.visible = false;
    G.scene.add(grp);
    return (G.sets[S.i] = { grp, list });
  }
  // Camera moves in orbit (degrees), dolly (distance), crane (height). Chosen by beat when the scene gives none.
  // prettier-ignore
  const RIGS = {
    dollyIn: [{ t: 0, orbit: -18, dolly: 14.5, crane: 2.9 }, { t: 8, orbit: 6, dolly: 11, crane: 2.3, ease: 'ioSine' }],
    orbit: [{ t: 0, orbit: 24, dolly: 12, crane: 1.9 }, { t: 8, orbit: -16, dolly: 11.6, crane: 2.7, ease: 'ioSine' }],
    crane: [{ t: 0, orbit: -8, dolly: 11, crane: 1.1 }, { t: 8, orbit: 6, dolly: 13, crane: 5.2, ease: 'ioCubic' }],
    dollyOut: [{ t: 0, orbit: 12, dolly: 9.8, crane: 2.2 }, { t: 8, orbit: -5, dolly: 14.6, crane: 3.1, ease: 'ioSine' }],
    whip: [{ t: 0, orbit: -46, dolly: 15.5, crane: 1.3 }, { t: 2.4, orbit: -9, dolly: 10.6, crane: 2, ease: 'outQuart' }, { t: 8, orbit: 9, dolly: 9.8, crane: 2.3, ease: 'ioSine' }],
    push: [{ t: 0, orbit: 4, dolly: 13.4, crane: 2.5 }, { t: 8, orbit: -3, dolly: 9.6, crane: 2.1, ease: 'ioSine' }],
  };
  // prettier-ignore
  const BEATRIG = { hook: 'dollyIn', curiosity: 'orbit', 'explain-setup': 'dollyOut', 'explain-mechanism': 'orbit', 'explain-proof': 'crane', 'explain-consequence': 'push', turn: 'whip', reframe: 'dollyOut', payoff: 'crane', closer: 'push' };
  function camAt(S, t) {
    const st = S.def.stage || {},
      track = st.cam || RIGS[BEATRIG[S.beat && S.beat.id] || 'dollyIn'],
      out = { orbit: 0, dolly: 11, crane: 2.2, fov: 34, look: [0, 2.35, 0], focus: 0 };
    for (const k of ['orbit', 'dolly', 'crane', 'fov', 'focus', 'look']) {
      const ks = track.filter(f => f[k] != null);
      if (!ks.length) continue;
      let a = ks[0],
        b = ks[0];
      for (const f of ks) {
        if (f.t <= t) a = f;
        b = f;
        if (f.t > t) break;
      }
      const u = a === b ? 0 : E(b.ease)(prog(t, a.t, b.t));
      out[k] = Array.isArray(a[k]) ? a[k].map((v, i) => lerp(v, b[k][i], u)) : lerp(a[k], b[k], u);
    }
    return out;
  }
  /** Render the stage for scene S at time t through the whole post chain. */
  function renderStage(S, t) {
    const def = S.def.bg,
      M = (cur.M = Object.assign({}, MOODS[(def && def.mood) || def] || MOODS.day, def && typeof def === 'object' ? def : null)),
      st = S.def.stage || {},
      rn = G.renderer,
      T = S.T;
    G.sets.forEach(s => {
      if (s) s.grp.visible = false;
    });
    const set = setFor(S);
    set.grp.visible = true;
    for (const p of set.list) {
      p.o.position.y = p.at[1] + Math.sin(T * 0.9 + p.ph) * p.fl;
      if (p.flat) p.o.rotation.set(PI / 2, 0, T * p.sp);
      else p.o.rotation.set(p.tilt[0] + T * p.sp * 0.6, T * p.sp, p.tilt[1]);
    }
    G.sky.material.uniforms.uZen.value.set(M.zen);
    G.sky.material.uniforms.uHor.value.set(M.hor);
    G.sky.material.uniforms.uSun.value.fromArray(M.sun);
    G.sky.material.uniforms.uSunCol.value.set(M.key);
    G.scene.fog.color.set(M.fog);
    G.ground.material.color.set(M.ground);
    G.hemi.color.set(M.hemi[0]);
    G.hemi.groundColor.set(M.hemi[1]);
    G.hemi.intensity = M.hemiI;
    G.key.color.set(M.key);
    G.key.intensity = M.keyI;
    G.key.position.fromArray(M.sun).multiplyScalar(1.6);
    G.rim.color.set(M.hor);
    G.rim.position.set(-M.sun[0], 4, -8);
    G.rim.intensity = 1.4;
    rn.toneMappingExposure = M.exp;
    G.motes.material.uniforms.uTime.value = T;
    G.motes.material.uniforms.uColor.value.set(M.part);
    G.motes.material.uniforms.uSize.value = 150 * (G.h / H) * (st.particles == null ? 1 : st.particles);
    // actor: pose track from the scene, position from stage.actor (or nudged by the 2D actor.x)
    const A = S.def.actor,
      sa = st.actor,
      show = sa !== false && (A || sa);
    G.orbi.root.visible = !!show;
    if (!show) G.orbi.root.position.set(0, 0, 0); // no actor: the focus below must not depend on where the last drawn scene left it
    if (show) {
      const at = (sa && sa.at) || [A && A.x != null ? ((A.x - 540) / 540) * 1.5 : 0, 0, 0],
        enter = A && A.enter != null ? A.enter : 0.3,
        k = enter <= 0 ? 1 : ease.outBack(prog(t, enter, enter + 0.8)); // enter ≤ 0: in place on the scene's first frame (as the 2D actor)
      G.orbi.root.position.set(at[0], 0, at[2]);
      G.orbi.root.scale.setScalar(((sa && sa.scale) || 1) * Math.max(0.001, k));
      G.orbi.root.rotation.y = (1 - k) * -2.5;
      poseOrbi(G.orbi, A && A.pose ? (Array.isArray(A.pose) ? R.poseAt(A.pose, t) : A.pose) : 'idle', T);
      G.orbi.root.position.x = at[0];
      G.orbi.root.position.z = at[2];
    }
    const c = camAt(S, t),
      a = (c.orbit * PI) / 180,
      cam = G.camera;
    cam.fov = c.fov;
    cam.position.set(c.look[0] + Math.sin(a) * c.dolly, c.crane, c.look[2] + Math.cos(a) * c.dolly);
    cam.lookAt(c.look[0], c.look[1], c.look[2]);
    cam.updateProjectionMatrix();
    G.sky.position.copy(cam.position);
    // 1 scene → HDR
    rn.setRenderTarget(G.main);
    rn.setClearColor(M.hor, 1);
    rn.clear();
    rn.render(G.scene, cam);
    // 2 depth of field at half resolution; focus on the actor unless the camera track says otherwise
    const u = G.mDof.uniforms;
    u.tColor.value = G.main.texture;
    u.tDepth.value = G.main.depthTexture;
    u.uTexel.value.set(1 / G.w, 1 / G.h);
    u.uNear.value = cam.near;
    u.uFar.value = cam.far;
    u.uFocus.value = c.focus || cam.position.distanceTo(G.orbi.root.position.clone().setY(1.2));
    u.uMaxBlur.value = 16 * (G.h / H);
    pass(G.mDof, G.dof);
    // 3 bloom: bright-pass, then three progressively smaller blurred levels
    G.mBright.uniforms.tColor.value = G.main.texture;
    G.mBright.uniforms.uTexel.value.set(1 / G.w, 1 / G.h);
    pass(G.mBright, G.b1);
    const blur = (src, tmp, dst) => {
      const bu = G.mBlur.uniforms;
      bu.tColor.value = src.texture;
      bu.uDir.value.set(1 / tmp.width, 0);
      pass(G.mBlur, tmp);
      bu.tColor.value = tmp.texture;
      bu.uDir.value.set(0, 1 / dst.height);
      pass(G.mBlur, dst);
    };
    blur(G.b1, G.b1b, G.b1);
    blur(G.b1, G.b2b, G.b2);
    blur(G.b2, G.b3b, G.b3);
    // 4 composite to the canvas: tone mapping and colour space happen here
    const f = G.mFinal.uniforms;
    f.tColor.value = G.main.texture;
    f.tDof.value = G.dof.texture;
    f.tB1.value = G.b1.texture;
    f.tB2.value = G.b2.texture;
    f.tB3.value = G.b3.texture;
    f.uBloom.value = M.bloom;
    f.uSeed.value = Math.floor(T * 24) * 1.37;
    pass(G.mFinal, null);
  }

  // ── 2D overlay paint: clean, soft-shadowed infographic shapes over the stage ─
  function fill(ctx, P, o = {}) {
    const g = o.grow == null ? 1 : clamp(o.grow);
    if (g <= 0 || P.length < 3) return;
    const b = bbox(P),
      cx = b[0] + b[2] / 2,
      cy = b[1] + b[3] / 2,
      k = g < 1 ? ease.outBack(g) : 1,
      color = o.color || PAL.coral;
    ctx.save();
    ctx.globalAlpha *= (o.alpha == null ? 1 : clamp(o.alpha)) * clamp(g * 3);
    if (k !== 1) {
      ctx.translate(cx, cy);
      ctx.scale(k, k);
      ctx.translate(-cx, -cy);
    }
    R.shadow(ctx, 'rgba(8,10,30,.35)', 26, 0, 12);
    ctx.fillStyle = grad.linear(ctx, b[0], b[1], b[0], b[1] + b[3], [R.shade(color, 0.2), color, R.shade(color, -0.18)]);
    trace(ctx, P, true, o.smooth);
    ctx.fill();
    R.noShadow(ctx);
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(255,255,255,.55)';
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
    ctx.lineWidth = o.pencil ? 3 : o.width || 12;
    ctx.save();
    ctx.translate(0, 7);
    ctx.strokeStyle = 'rgba(8,10,30,.3)';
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
    const color = o.color || PAL.coral;
    ctx.save();
    ctx.globalAlpha *= o.alpha == null ? 1 : clamp(o.alpha);
    if (r > 8) {
      ctx.fillStyle = 'rgba(8,10,30,.26)';
      shapes.circle(ctx, x, y + r * 0.22, r * 1.02);
      ctx.fill();
    }
    ctx.fillStyle = grad.radial(ctx, x, y, 0, r, [R.shade(color, 0.5), color, R.shade(color, -0.25)], x - r * 0.35, y - r * 0.4);
    shapes.circle(ctx, x, y, r);
    ctx.fill();
    ctx.restore();
  }

  R.style({
    id: 'three3d',
    requires: ['three'],
    gpu: true, // full quality needs a real GPU (record.py --gpu); software renderers get the draft tier, see init()
    palette: PAL,
    fonts: { display: 'Space Grotesk', body: 'Space Grotesk' },
    moods: MOODS,
    contrast: () => '#ffffff',
    init,
    resize,

    /** The 3D stage is the background: render it, then blit it onto the 2D frame. */
    background(ctx, S, t) {
      renderStage(S, t);
      ctx.drawImage(G.canvas, 0, 0, W, H);
    },
    /** Grain, vignette and bloom live in the GL post chain; nothing to add in 2D. */
    texture() {},
    /** Gentle scrims so titles and captions stay readable over any shot. */
    decorate(ctx) {
      ctx.fillStyle = grad.linear(ctx, 0, 0, 0, 620, ['rgba(8,10,30,.5)', 'rgba(8,10,30,0)']);
      ctx.fillRect(0, 0, W, 620);
      ctx.fillStyle = grad.linear(ctx, 0, 1380, 0, H, ['rgba(8,10,30,0)', 'rgba(8,10,30,.45)']);
      ctx.fillRect(0, 1380, W, H - 1380);
    },

    character: {
      name: 'Orbi',
      poses: POSES,
      inStage: true,
      /** Orbi alone on a transparent ground, for scenes that place the character in 2D with S.char(). */
      draw(ctx, pose, t) {
        const s = G.solo,
          rn = G.renderer,
          side = Math.min(G.w, G.h);
        poseOrbi(s.orbi, pose, t);
        s.cam.position.set(0, 1.25, 7.6);
        s.cam.lookAt(0, 1.25, 0);
        rn.setRenderTarget(null);
        rn.setViewport(0, 0, side, side);
        rn.setClearColor(0x000000, 0);
        rn.clear();
        rn.render(s.scene, s.cam);
        rn.setViewport(0, 0, G.w, G.h);
        ctx.drawImage(G.canvas, 0, G.h - side, side, side, -290, -536, 580, 580);
      },
    },

    titleStyle: {
      font: 'display',
      weight: 700,
      size: 96,
      lineHeight: 1.08,
      tracking: -0.01,
      effect: 'slide',
      stagger: 0.07,
      dur: 0.65,
      color: '#ffffff',
      accent: PAL.sun,
      y: 330,
      maxWidth: 900,
      paint(ctx, w) {
        ctx.fillStyle = 'rgba(8,10,30,.4)';
        ctx.fillText(w.text, w.x, w.y + w.size * 0.06);
        ctx.fillStyle = w.em ? PAL.sun : '#ffffff';
        ctx.fillText(w.text, w.x, w.y);
      },
    },
    captionStyle: { chip: 'rgba(12,14,34,.82)', color: '#ffffff', highlight: PAL.sun, activeColor: '#12142a' },

    transition: { type: 'dissolve', duration: 0.8, ease: 'ioCubic', band: 0.1, scale: 0.03 },

    sfxPalette: {
      signature: ['swell', 'glassPing', 'boom'],
      transition: { fx: 'swell', gain: 0.6 },
      title: { fx: 'glassPing', gain: 0.35 },
      accent: { fx: 'boom', gain: 0.6 },
      reverb: { size: 2.6, wet: 0.26 },
      tone: 1,
      mood: 'wonder',
    },

    paint: { fill, stroke, dot },
  });
})(window.Reel);
