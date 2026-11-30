/*!
 * styles/space.js — cinematic space: a real 3D Earth, the sun on its limb
 * ─────────────────────────────────────────────────────────────────────────────
 * The background of every scene is a shot from orbit, rendered with Three.js:
 * a sphere with procedural continents, drifting cloud, an ocean glint, city
 * lights on the night side and a glowing atmosphere, lit by one sun. The mood
 * picks the shot — sunrise over the limb, a half-lit globe, the night side,
 * a distant planet inside its magnetic field. Stars, golden rays, the sun's
 * bloom and lens flare are added in 2D so they stay sharp at any 3D quality.
 * Scene shapes are lit glass and small shaded worlds. Character: Nova.
 *
 * Scene options (in bg):  { mood, field: true|false, lon: degrees facing the camera, spin: turns per minute }
 * 3D quality: the globe is one cheap shader, so the CPU renderer can draw it at
 * full size; `?stage3d=draft` (record.py --stage3d draft) halves its resolution.
 */
(function (R) {
  'use strict';
  const { W, H, PI, TAU, clamp, lerp, rgba, pts, shapes, rng, noise, grad, sprite, makeCanvas } = R,
    K = R.kit;

  // paper = starlight, ink = the void; teal air, deep blue sea, golden sun
  const P = K.palette({
    paper: '#f4efe4',
    ink: '#03060c',
    accent: '#f6c56a',
    colors: ['#f6c56a', '#2fb3a8', '#ffe2a8', '#2f6fb0', '#081726', '#8fd6d0'],
  });
  const VOID = K.mx(P.ink, '#000000', 0.4),
    LIGHT = P.paper,
    GOLD = R.lift(P.accent, 0.82),
    AIR = R.lift(P.colors[1], 0.7),
    cur = { M: null, T: 0, sun: [W, 0], dark: true };
  const tone = c => K.lift(c, 0.7);
  let T3 = null,
    G = null;

  // ── the planet's surface, painted once ──────────────────────────────────
  // Land on a 5° grid, 90°N → 90°S: per row the runs of columns (0 = 180°W) that are land.
  // prettier-ignore
  const LAND = [[], [[18,22],[24,30]], [[12,19],[22,31],[39,40],[55,57]], [[11,20],[25,31],[50,59],[62,64]], [[3,23],[25,30],[39,71]],
    [[3,17],[20,23],[26,27],[31,33],[37,70]], [[4,5],[9,16],[20,23],[34,35],[37,63],[67,68]], [[10,24],[34,35],[37,63],[67,67]], [[11,23],[35,64]],
    [[11,21],[34,41],[44,62],[64,64]], [[11,20],[34,35],[39,61],[63,64]], [[12,19],[34,60],[62,63]], [[13,16],[19,19],[33,60]],
    [[14,16],[18,20],[32,47],[49,60]], [[15,18],[21,22],[32,46],[50,52],[55,57],[60,60]], [[17,19],[32,45],[51,51],[55,57],[60,61]],
    [[19,25],[33,45],[52,52],[55,56],[61,61]], [[20,25],[38,44],[55,59]], [[20,27],[38,44],[56,60],[62,63]], [[20,28],[38,43],[57,58],[63,65]],
    [[20,28],[38,43],[45,45],[62,64]], [[21,28],[38,43],[45,45],[60,65]], [[22,27],[38,42],[44,45],[58,65]], [[21,26],[39,42],[58,66]],
    [[21,25],[39,41],[59,60],[63,66]], [[21,24],[64,65],[71,71]], [[21,23],[65,65],[70,70]], [[21,22]], [[21,22]], [], [[24,24]], [[23,24],[46,66]],
    [[6,23],[32,67]], [[0,71]], [[0,71]], [[0,71]]];
  // prettier-ignore
  const DRY = [[10,23,22,7],[47,23,8,7],[60,36,9,6],[95,41,13,5],[130,-25,12,7],[20,-24,6,6],[-69,-24,3,8],[-110,31,6,5]]; // deserts: lon, lat, σlon, σlat
  // prettier-ignore
  const CITIES = [[-78,39,6,1],[-88,41,6,.8],[-96,31,5,.6],[-81,27,2,.5],[-120,36,3,.6],[-99,19.5,2.5,.6],[-46,-23,4,.8],[-58.5,-34.5,2,.5],[-72,7,4,.3],
    [-77,-12,1.5,.25],[-70.6,-33.4,1.5,.25],[3,49,7,1],[-2,53,3,.7],[-4,40,4,.5],[12,43,3.5,.7],[20,50,7,.7],[37.6,55.7,3,.5],[31,29,2,.6],[33,37,5,.5],
    [51,26,3,.5],[5,7,4,.4],[28,-26,2.5,.4],[36,-1,2.5,.15],[78,22,9,1],[72,31,3,.5],[90,24,2,.5],[116,33,7,1],[113.5,22.8,2,.7],[127,37,1.6,.6],
    [138,35.5,2.4,.9],[121,24,1,.3],[108,-7,3,.5],[100.5,13.7,1.5,.4],[121,14.6,1.2,.3],[106,16,3,.3],[148,-35,4,.4],[116,-32,1,.15],[175,-38,1.5,.1],
    [60,55,6,.2],[83,55,6,.2],[105,53,6,.15]]; // lights: lon, lat, σ, weight
  const cell = (c, r) => {
    if (r < 0 || r > 35) return r > 35 ? 1 : 0;
    c = ((c % 72) + 72) % 72;
    for (const run of LAND[r]) if (c >= run[0] && c <= run[1]) return 1;
    return 0;
  };
  /** Land-ness at a longitude / latitude in degrees: the coarse map smoothed, then roughened so coasts look natural. */
  function landAt(lon, lat) {
    const fc = (lon + 180) / 5 - 0.5,
      fr = (90 - lat) / 5 - 0.5,
      c0 = Math.floor(fc),
      r0 = Math.floor(fr),
      u = fc - c0,
      v = fr - r0,
      a = lerp(lerp(cell(c0, r0), cell(c0 + 1, r0), u), lerp(cell(c0, r0 + 1), cell(c0 + 1, r0 + 1), u), v),
      la = (lat * PI) / 180,
      lo = (lon * PI) / 180,
      x = Math.cos(la) * Math.cos(lo),
      y = Math.sin(la),
      z = Math.cos(la) * Math.sin(lo);
    return a + (noise.fbm3(x * 5 + 7, y * 5 + 3, z * 5 + 11, { octaves: 4 }) - 0.5) * 0.75;
  }
  const dryAt = (lon, lat) => {
    let d = 0;
    for (const [x, y, sx, sy] of DRY) d = Math.max(d, Math.exp(-(((lon - x) / sx) ** 2 + ((lat - y) / sy) ** 2) / 2));
    return d;
  };
  function paintSurface() {
    const w = 1536,
      h = 768,
      day = makeCanvas(w, h, true),
      night = makeCanvas(w, h, true),
      cloud = makeCanvas(768, 384, true),
      dc = day.getContext('2d'),
      nc = night.getContext('2d'),
      cc = cloud.getContext('2d'),
      di = dc.createImageData(w, h),
      ni = nc.createImageData(w, h),
      d = di.data,
      n = ni.data,
      sea = R.parseColor(K.mx('#0a2c4c', P.colors[3], 0.3)),
      shoal = R.parseColor(K.mx('#1a6276', P.colors[1], 0.25)),
      mask = new Uint8Array(w * h),
      mixc = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k],
      C = { forest: [46, 84, 52], grass: [92, 112, 66], sand: [188, 158, 104], rock: [118, 104, 86], tundra: [112, 122, 100], ice: [236, 242, 246] };
    for (let py = 0; py < h; py++) {
      const lat = 90 - ((py + 0.5) / h) * 180,
        al = Math.abs(lat);
      for (let px = 0; px < w; px++) {
        const lon = ((px + 0.5) / w) * 360 - 180,
          v = landAt(lon, lat),
          i = (py * w + px) * 4,
          g = noise.hash(px, py, 1, 9) * 0.1 - 0.05;
        let c;
        if (v > 0.5) {
          mask[py * w + px] = 1;
          const dry = dryAt(lon, lat),
            hgt = clamp((v - 0.5) * 2.4);
          c = al < 24 ? C.forest : al < 52 ? mixc(C.forest, C.grass, (al - 24) / 28) : mixc(C.grass, C.tundra, clamp((al - 52) / 14));
          c = mixc(c, C.sand, clamp(dry * 1.5));
          c = mixc(c, C.rock, hgt * 0.45);
          if (al > 66 || lat < -60 || (lat > 59 && lon > -58 && lon < -18))
            c = mixc(c, C.ice, clamp((al - 60) / 8 + (lat < -60 ? 1 : 0) + (lon > -58 && lon < -18 && lat > 59 ? 1 : 0)));
          n[i + 1] = 0;
        } else {
          c = mixc(sea, shoal, clamp((v - 0.2) * 3.3) ** 2);
          if (al > 74) c = mixc(c, C.ice, clamp((al - 74) / 8) * 0.8); // sea ice
          n[i + 1] = 255; // green channel of the night map marks open water (for the sun's glint)
        }
        d[i] = c[0] * (1 + g);
        d[i + 1] = c[1] * (1 + g);
        d[i + 2] = c[2] * (1 + g);
        d[i + 3] = n[i + 3] = 255;
      }
    }
    dc.putImageData(di, 0, 0);
    // city lights: seeded scatter around the populated regions, kept only where there is land
    const r = rng(2024),
      gauss = () => (r() + r() + r() + r() - 2) * 0.87;
    const put = (lon, lat, a) => {
      const px = Math.floor(((lon + 180) / 360) * w),
        py = Math.floor(((90 - lat) / 180) * h);
      if (px < 0 || px >= w || py < 0 || py >= h || !mask[py * w + px]) return;
      const i = (py * w + px) * 4;
      n[i] = Math.min(255, n[i] + a);
    };
    for (const [lon, lat, s, wgt] of CITIES) {
      for (let k = 0; k < wgt * 520; k++) put(lon + gauss() * s, lat + gauss() * s * 0.8, r.range(40, 170));
      for (let k = 0; k < wgt * 24; k++) {
        const x = lon + gauss() * s * 0.25,
          y = lat + gauss() * s * 0.2;
        for (const [ox, oy] of [[0, 0], [0.24, 0], [0, 0.24], [0.24, 0.24]]) put(x + ox, y + oy, 255); // prettier-ignore
      }
    }
    for (let k = 0; k < 5000; k++) put(r.range(-170, 180), r.range(-50, 68), r.range(14, 50)); // thin scatter everywhere people live
    nc.putImageData(ni, 0, 0);
    // cloud: warped noise, denser along the storm tracks
    const ci = cc.createImageData(768, 384),
      cd = ci.data;
    for (let py = 0; py < 384; py++) {
      const la = ((90 - ((py + 0.5) / 384) * 180) * PI) / 180,
        band = 0.55 + 0.45 * Math.cos(la * 4) ** 2;
      for (let px = 0; px < 768; px++) {
        const lo = ((px + 0.5) / 768) * TAU,
          x = Math.cos(la) * Math.cos(lo),
          y = Math.sin(la),
          z = Math.cos(la) * Math.sin(lo),
          wx = noise.fbm3(x * 2 + 5, y * 2, z * 2, { octaves: 3 }) * 1.6,
          v = noise.fbm3(x * 3.2 + wx, y * 5 + wx, z * 3.2 - wx, { octaves: 4 }),
          a = clamp((v * band - 0.3) * 3.4),
          i = (py * 768 + px) * 4;
        cd[i] = cd[i + 1] = cd[i + 2] = 255 * a * a * (3 - 2 * a);
        cd[i + 3] = 255;
      }
    }
    cc.putImageData(ci, 0, 0);
    return { day, night, cloud };
  }

  // ── the 3D stage ─────────────────────────────────────────────────────────
  const VERT = `varying vec3 vN; varying vec3 vV; varying vec2 vUv;
    void main(){ vUv = uv; vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`;
  const FRAG_EARTH = `uniform sampler2D tDay; uniform sampler2D tNight; uniform sampler2D tCloud; uniform vec3 uSun; uniform vec3 uAir; uniform vec3 uCity; uniform float uDrift;
    varying vec3 vN; varying vec3 vV; varying vec2 vUv;
    void main(){
      vec3 N = normalize(vN); float ndl = dot(N, uSun);
      float day = smoothstep(-0.1, 0.24, ndl);
      vec3 albedo = texture2D(tDay, vUv).rgb; vec4 nt = texture2D(tNight, vUv);
      float cl = texture2D(tCloud, vec2(vUv.x + uDrift, vUv.y)).r;
      vec3 lit = albedo * (0.02 + 1.25 * max(ndl, 0.0));
      lit = mix(lit, vec3(0.03 + 1.05 * max(ndl, 0.0)), cl * 0.9);
      vec3 Hv = normalize(uSun + vV);
      lit += vec3(1.0, 0.9, 0.7) * pow(max(dot(N, Hv), 0.0), 70.0) * nt.g * (1.0 - cl) * 0.9 * day;
      lit += vec3(1.0, 0.45, 0.18) * 0.22 * smoothstep(-0.05, 0.12, ndl) * (1.0 - smoothstep(0.12, 0.42, ndl)) * (0.4 + cl);
      vec3 night = uCity * nt.r * (1.0 - day) * (1.0 - cl * 0.75) * 2.6;
      float rim = pow(1.0 - max(dot(N, vV), 0.0), 2.8);
      vec3 col = lit + night + uAir * rim * (0.1 + 1.1 * smoothstep(-0.35, 0.45, ndl));
      gl_FragColor = vec4(col, 1.0);
      #include <colorspace_fragment>
    }`;
  const FRAG_AIR = `uniform vec3 uSun; uniform vec3 uAir; uniform float uEdge; varying vec3 vN; varying vec3 vV; varying vec2 vUv;
    void main(){
      vec3 N = normalize(vN);
      float k = clamp(-dot(N, normalize(vV)) / uEdge, 0.0, 1.0);
      float a = pow(k, 2.4) * (0.16 + 0.95 * smoothstep(-0.5, 0.55, dot(N, uSun)));
      gl_FragColor = vec4(uAir * a, 0.0);
      #include <colorspace_fragment>
    }`;
  function init() {
    T3 = window.THREE;
    if (!T3) throw new Error('space style needs THREE (build.py inlines vendor/three.min.js)');
    const probe = document.createElement('canvas').getContext('webgl'),
      dbg = probe && probe.getExtension('WEBGL_debug_renderer_info'),
      gpuName = String(probe ? (dbg ? probe.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : probe.getParameter(probe.RENDERER)) : 'none'),
      soft = /swiftshader|llvmpipe|softpipe|software/i.test(gpuName),
      asked = (/[?#&]stage3d=(full|draft)\b/.exec(window.location.search + window.location.hash) || [])[1],
      tier = asked || (soft ? 'draft' : 'full'); // a software renderer shades every pixel on the CPU: draw the globe at half size there
    Object.assign(R.styles.space, { tier, renderer: gpuName });
    const canvas = makeCanvas(W, H, true),
      renderer = new T3.WebGLRenderer({ canvas, antialias: !soft, alpha: true, premultipliedAlpha: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(1);
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = T3.SRGBColorSpace;
    const maps = paintSurface(),
      tex = (c, srgb) => {
        const t = new T3.CanvasTexture(c);
        t.wrapS = T3.RepeatWrapping;
        t.colorSpace = srgb ? T3.SRGBColorSpace : T3.NoColorSpace;
        t.anisotropy = soft ? 1 : 8;
        return t;
      },
      col = c => new T3.Color(R.hex(c)),
      sun = new T3.Vector3(0, 0, 1),
      shell = 1.11,
      earthMat = new T3.ShaderMaterial({
        vertexShader: VERT,
        fragmentShader: FRAG_EARTH,
        uniforms: {
          tDay: { value: tex(maps.day, true) },
          tNight: { value: tex(maps.night) },
          tCloud: { value: tex(maps.cloud) },
          uSun: { value: sun },
          uAir: { value: col(AIR) },
          uCity: { value: col(K.mx(GOLD, '#fff1d6', 0.35)) },
          uDrift: { value: 0 },
        },
      }),
      airMat = new T3.ShaderMaterial({
        vertexShader: VERT,
        fragmentShader: FRAG_AIR,
        uniforms: { uSun: { value: sun }, uAir: { value: col(AIR) }, uEdge: { value: Math.sqrt(1 - 1 / (shell * shell)) } },
        side: T3.BackSide,
        transparent: true,
        blending: T3.AdditiveBlending,
        depthWrite: false,
      }),
      scene = new T3.Scene(),
      camera = new T3.PerspectiveCamera(20, W / H, 0.5, 60),
      planet = new T3.Group(), // position and size in the shot
      axis = new T3.Group(), // the tilt of the axis
      globe = new T3.Mesh(new T3.SphereGeometry(1, 96, 64), earthMat),
      air = new T3.Mesh(new T3.SphereGeometry(shell, 64, 40), airMat);
    camera.position.set(0, 0, 12);
    axis.rotation.z = (-23.4 * PI) / 180;
    axis.add(globe);
    planet.add(axis, air);
    scene.add(planet);
    G = { canvas, renderer, scene, camera, planet, axis, globe, air, sun, earthMat, tier, w: 0, h: 0 };
    resize(W, H);
  }
  function resize(w, h) {
    if (!G) return;
    if (G.tier === 'draft') {
      const k = Math.max(0.5, Math.min(1, (W * 0.5) / w));
      w = Math.round(w * k);
      h = Math.round(h * k);
    }
    if (G.w === w && G.h === h) return;
    G.w = w;
    G.h = h;
    G.renderer.setSize(w, h, false);
  }
  // One shot per mood: where the planet sits (px), how big, where the sun is on screen (or its direction when it is out of frame).
  // prettier-ignore
  const SHOTS = {
    day:   { x: 540, y: 2360, r: 1300, sun: [770, 1010], rise: 9, lon: 15, field: false },   // sunrise over the limb
    warm:  { x: 250, y: 1560, r: 640, dir: [0.74, 0.38, 0.56], lon: -70, field: false },     // a gibbous globe, rays from off-frame
    cool:  { x: 540, y: 1240, r: 300, dir: [-0.62, 0.3, 0.72], lon: 100, field: true },      // the planet inside its magnetic field
    night: { x: 540, y: 2430, r: 1380, sun: [600, 1160], rise: 0, lon: 20, field: false },   // the night side, the sun still behind it
    soft:  { x: 800, y: 760, r: 210, dir: [-0.5, 0.25, 0.83], lon: 140, field: true },       // far away
    vivid: { x: -330, y: 1660, r: 1240, sun: [900, 840], rise: 5, lon: -50, field: false },  // close in, the sun clearing the edge
  };
  const PX = (2 * 12 * Math.tan((10 * PI) / 180)) / H; // world units per pixel at the planet's distance
  function stage(S, t) {
    const M = cur.M,
      shot = Object.assign({}, SHOTS[M.key], M.def),
      sun = shot.sun ? [shot.sun[0], shot.sun[1] - (shot.rise || 0) * t] : null;
    G.planet.position.set((shot.x - W / 2) * PX, -(shot.y - H / 2) * PX, 0);
    G.planet.scale.setScalar(shot.r * PX);
    G.globe.rotation.y = PI / 2 - ((shot.lon + 180) * PI) / 180 + (S.T * ((shot.spin == null ? 0.12 : shot.spin) * TAU)) / 60;
    G.earthMat.uniforms.uDrift.value = S.T * 0.0016;

    if (sun)
      G.sun.set((sun[0] - W / 2) / 5445, -(sun[1] - H / 2) / 5445, -1).normalize(); // a sun in frame is behind the planet: this is where its light comes from
    else G.sun.set(shot.dir[0], shot.dir[1], shot.dir[2]).normalize();
    G.renderer.render(G.scene, G.camera);
    return { shot, sun };
  }

  // ── 2D: stars, the sun, its rays and flare ──────────────────────────────
  const stars = () =>
    sprite('space:stars', W, H, c => {
      const r = rng(88);
      c.fillStyle = VOID;
      c.fillRect(0, 0, W, H);
      for (let i = 0; i < 12; i++) {
        // the faint band of the galaxy
        const u = r(),
          x = u * W * 1.2 - 100,
          y = 300 + u * 1100 + r.range(-160, 160),
          rad = r.range(220, 460);
        c.fillStyle = grad.radial(c, x, y, 0, rad, [rgba(K.mx(P.colors[3], P.colors[1], r()), 0.1), 'rgba(0,0,0,0)']);
        c.fillRect(x - rad, y - rad, rad * 2, rad * 2);
      }
      for (let i = 0; i < 1500; i++) {
        const m = r() ** 3,
          s = 0.6 + m * 2.2;
        c.fillStyle = rgba(r() < 0.2 ? '#ffd9a8' : r() < 0.3 ? '#a9d4ff' : '#ffffff', 0.25 + m * 0.75);
        c.beginPath();
        c.arc(r() * W, r() * H, s, 0, TAU);
        c.fill();
      }
    });
  const bloom = () =>
    sprite('space:bloom:' + GOLD, 512, 512, c => {
      c.fillStyle = grad.radial(c, 256, 256, 0, 256, [[0, 'rgba(255,255,255,1)'], [0.05, rgba('#fff3d0', 0.95)], [0.14, rgba(GOLD, 0.55)], [0.4, rgba(GOLD, 0.14)], [1, rgba(GOLD, 0)]]); // prettier-ignore
      c.fillRect(0, 0, 512, 512);
    });
  /** Golden rays fanning out of a point: soft wedges that turn slowly. */
  function rays(ctx, x, y, T, strength, len) {
    const r = rng(5);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.translate(x, y);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * TAU + r.range(-0.12, 0.12) + T * 0.012 * (i % 2 ? 1 : -1),
        l = len * r.range(0.45, 1),
        wd = r.range(0.016, 0.05);
      ctx.fillStyle = grad.linear(ctx, 0, 0, Math.cos(a) * l, Math.sin(a) * l, [rgba(GOLD, 0.2 * strength), rgba(GOLD, 0)]);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a - wd) * l, Math.sin(a - wd) * l);
      ctx.lineTo(Math.cos(a + wd) * l, Math.sin(a + wd) * l);
      ctx.fill();
    }
    ctx.restore();
  }
  /**
   * The magnetic field: dipole lines r = L·cos²λ on three shells, tilted 11° off the spin axis, with charge flowing
   * along them. Drawn in 2D so the lines stay crisp; the half behind the planet goes down before the globe, the rest after.
   */
  function fieldLines(ctx, ex, ey, r, T, front) {
    const tilt = ((11 - 23.4) * PI) / 180,
      ct = Math.cos(tilt),
      st = Math.sin(tilt);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    ctx.setLineDash([30, 16]);
    ctx.lineDashOffset = -T * 46;
    for (const [L, a] of [
      [1.7, 0.55],
      [2.4, 0.42],
      [3.3, 0.3],
    ]) {
      // prettier-ignore
      ctx.strokeStyle = rgba(AIR, a * (front ? 1 : 0.5));
      ctx.lineWidth = front ? 2.6 : 2;
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const lon = (i / 10) * TAU + 0.3,
          lim = Math.acos(Math.sqrt(1 / L));
        let pen = false;
        for (let k = 0; k <= 40; k++) {
          const la = -lim + (k / 40) * 2 * lim,
            rr = L * Math.cos(la) ** 2,
            x0 = rr * Math.cos(la) * Math.cos(lon),
            y0 = rr * Math.sin(la),
            z = rr * Math.cos(la) * Math.sin(lon);
          if (z >= 0 !== front) {
            pen = false;
            continue;
          }
          const x = ex + (x0 * ct - y0 * st) * r,
            y = ey - (x0 * st + y0 * ct) * r;
          if (pen) ctx.lineTo(x, y);
          else ctx.moveTo(x, y);
          pen = true;
        }
      }
      ctx.stroke();
    }
    ctx.restore();
  }
  function flare(ctx, x, y, vis) {
    if (vis <= 0.01) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const b = bloom(),
      s = 520 + 520 * vis;
    ctx.globalAlpha = 0.25 + 0.75 * vis;
    ctx.drawImage(b, x - s / 2, y - s / 2, s, s);
    ctx.globalAlpha = 0.6 * vis; // the anamorphic streak
    ctx.drawImage(b, x - 900, y - 14, 1800, 28);
    const cx = W / 2, // ghosts on the line through the centre of the lens
      cy = H / 2;
    for (const [k, rad, col, a] of [
      [0.35, 26, AIR, 0.22],
      [0.62, 60, GOLD, 0.1],
      [1.25, 38, '#ffffff', 0.12],
      [1.7, 110, AIR, 0.07],
      [2.1, 22, GOLD, 0.2],
    ]) {
      // prettier-ignore
      const gx = lerp(x, cx, k),
        gy = lerp(y, cy, k);
      ctx.globalAlpha = a * vis;
      ctx.fillStyle = col;
      shapes.circle(ctx, gx, gy, rad);
      ctx.fill();
    }
    ctx.restore();
  }

  // ── brushes: lit glass and small worlds ─────────────────────────────────
  const sunSide = () => {
    const d = Math.hypot(cur.sun[0] - W / 2, cur.sun[1] - H / 2) || 1;
    return [(cur.sun[0] - W / 2) / d, (cur.sun[1] - H / 2) / d];
  };
  const paint = K.brushes(
    {
      fill(ctx, Q, o, c) {
        const b = K.box(Q),
          [sx, sy] = sunSide();
        K.path(ctx, Q, o);
        ctx.fillStyle = rgba(VOID, 0.6);
        ctx.fill();
        ctx.fillStyle = grad.linear(ctx, b.cx + sx * b.r, b.cy + sy * b.r, b.cx - sx * b.r, b.cy - sy * b.r, [
          rgba(K.tint(c, '#ffffff', 0.3), 0.95),
          rgba(c, 0.7),
          rgba(K.mx(c, VOID, 0.6), 0.6),
        ]);
        ctx.fill();
        ctx.lineJoin = 'round';
        ctx.strokeStyle = rgba(c, 0.14);
        ctx.lineWidth = 16;
        ctx.stroke();
        ctx.strokeStyle = rgba(K.tint(c, '#ffffff', 0.55), 0.9);
        ctx.lineWidth = o.char ? 2.5 : 3;
        ctx.stroke();
      },
      stroke(ctx, D, o, c, w) {
        K.line(ctx, D);
        if (!o.pencil) {
          ctx.strokeStyle = rgba(c, 0.1);
          ctx.lineWidth = w * 2.4;
          ctx.stroke();
          ctx.strokeStyle = rgba(c, 0.55);
          ctx.lineWidth = w * 0.9;
          ctx.stroke();
        }
        ctx.strokeStyle = o.pencil ? rgba(c, 0.8) : K.tint(c, '#ffffff', 0.6);
        ctx.lineWidth = o.pencil ? w : Math.max(2, w * 0.3);
        ctx.stroke();
      },
      dot(ctx, x, y, r, o, c) {
        const [sx, sy] = sunSide();
        if (r < 10) {
          ctx.fillStyle = rgba(c, 0.25);
          shapes.circle(ctx, x, y, r * 2.2);
          ctx.fill();
          ctx.fillStyle = K.tint(c, '#ffffff', 0.5);
          shapes.circle(ctx, x, y, r);
          return ctx.fill();
        }
        ctx.fillStyle = grad.radial(ctx, x, y, r * 0.9, r * 1.5, [rgba(c, 0.3), rgba(c, 0)]); // its own thin atmosphere
        ctx.fillRect(x - r * 1.5, y - r * 1.5, r * 3, r * 3);
        ctx.fillStyle = grad.radial(
          ctx,
          x,
          y,
          r * 0.05,
          r * 1.55,
          [K.tint(c, '#ffffff', 0.55), c, K.mx(c, VOID, 0.82), VOID],
          x + sx * r * 0.55,
          y + sy * r * 0.55,
        ); // a small world with a day side
        shapes.circle(ctx, x, y, r);
        ctx.fill();
      },
    },
    { fill: () => AIR, line: () => LIGHT, tone, grow: R.ease.outCubic },
  );

  /** Nova: a small astronaut drifting on a tether of light. */
  const drawNova = K.mascot({
    paint,
    body: 'dome',
    legs: false,
    shadow: false,
    col: () => ({ body: '#dfe6ee', limb: '#b9c4d2', hand: '#f4f7fa', ink: GOLD, white: '#ffffff' }),
    squash: 0.6,
    arm: 24,
    face: { y: -232, size: 1.25, mouthY: 28 },
    back(ctx, g, api, t) {
      api.fill(pts.roundRect(-92, -210, 184, 150, 30), '#8a97a8', { smooth: false, seed: 61 }); // life-support pack
      ctx.strokeStyle = rgba(AIR, 0.5); // the tether
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-60, -80);
      ctx.bezierCurveTo(-160, 20 + Math.sin(t) * 20, -90, 120, -240, 190 + Math.sin(t * 0.7) * 26);
      ctx.stroke();
    },
    extra(ctx) {
      ctx.fillStyle = '#0a1622'; // the visor: dark glass with a streak of sun in it
      shapes.ellipse(ctx, 0, -236, 96, 68);
      ctx.fill();
      ctx.strokeStyle = rgba(GOLD, 0.8);
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,.3)';
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, -236, 74, PI * 1.12, PI * 1.38);
      ctx.stroke();
    },
  });

  R.style({
    id: 'space',
    requires: ['three', 'kit'],
    gpu: true,
    palette: Object.assign({}, P, { ink: LIGHT, paper: VOID, white: '#ffffff', colors: P.bright, list: P.bright, accent: GOLD }),
    fonts: { display: 'Playfair Display', body: 'Space Grotesk' },
    contrast: () => LIGHT,
    init,
    resize,
    blank: ctx => {
      ctx.fillStyle = VOID;
      ctx.fillRect(0, 0, W, H);
    },

    /** Stars, the sun behind the planet, the planet itself, then the light that spills over it. */
    background(ctx, S, t) {
      cur.M = K.mood(S, P);
      cur.T = S.T;
      ctx.drawImage(stars(), 0, 0);
      const { shot, sun } = stage(S, t),
        ex = shot.x,
        ey = shot.y;
      let vis = 0;
      if (sun) {
        cur.sun = sun;
        vis = clamp((Math.hypot(sun[0] - ex, sun[1] - ey) - shot.r + 34) / 70); // how much of the disc has cleared the limb
        if (vis > 0) {
          ctx.fillStyle = '#ffffff';
          shapes.circle(ctx, sun[0], sun[1], 30);
          ctx.fill();
          rays(ctx, sun[0], sun[1], S.T, vis, 1500);
        }
      } else {
        cur.sun = [W / 2 + shot.dir[0] * 4000, H / 2 - shot.dir[1] * 4000];
        rays(ctx, shot.dir[0] > 0 ? W + 140 : -140, shot.dir[1] > 0 ? 120 : H - 120, S.T, 0.55, 2100);
      }
      if (shot.field) fieldLines(ctx, ex, ey, shot.r, S.T, false);
      ctx.drawImage(G.canvas, 0, 0, W, H);
      if (shot.field) fieldLines(ctx, ex, ey, shot.r, S.T, true);
      if (!sun) return;
      const d = Math.hypot(sun[0] - ex, sun[1] - ey) || 1, // the point of the limb the sun stands behind: it glows first
        lx = ex + ((sun[0] - ex) / d) * shot.r,
        ly = ey + ((sun[1] - ey) / d) * shot.r,
        near = clamp(1 - (shot.r - d) / 190);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.85 * near;
      ctx.drawImage(bloom(), lx - 330, ly - 330, 660, 660);
      ctx.restore();
      flare(ctx, sun[0], sun[1], vis);
    },

    /** Fine grain and a deep vignette: a lens, not a diagram. */
    texture(ctx, t) {
      K.grain(ctx, { amount: 0.05, dark: '#000000', light: '#ffffff' }); // still grain: a moving one would triple the size of every recording
      K.vignette(ctx, '#000000', 0.5, 0.32, 0.7);
    },

    /** Scrims so words stay readable over a bright limb, and a hairline with a star under the title. */
    decorate(ctx, S, t) {
      ctx.fillStyle = grad.linear(ctx, 0, 0, 0, 640, [rgba(VOID, 0.55), rgba(VOID, 0)]);
      ctx.fillRect(0, 0, W, 640);
      if (S.def.decor === false) return;
      const k = clamp((t - 1.2) / 0.8),
        y = 150;
      if (k <= 0) return;
      ctx.strokeStyle = rgba(GOLD, 0.7 * k);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(W / 2 - 190 * k, y);
      ctx.lineTo(W / 2 - 22, y);
      ctx.moveTo(W / 2 + 22, y);
      ctx.lineTo(W / 2 + 190 * k, y);
      ctx.stroke();
      ctx.fillStyle = rgba(GOLD, k);
      R.shapes.sparkle(ctx, W / 2, y, 13, 5);
      ctx.fill();
    },

    character: { name: 'Nova', draw: drawNova, poses: R.POSES },

    titleStyle: {
      font: 'display',
      weight: 600,
      size: 108,
      lineHeight: 1.1,
      effect: 'fade',
      stagger: 0.14,
      dur: 1.0,
      color: LIGHT,
      accent: GOLD,
      y: 340,
      maxWidth: 900,
      /** Serif titles in starlight; emphasis in gold. A soft dark seat keeps them clear of the stars. */
      paint(ctx, w) {
        R.type.paintWord(ctx, w.text, w.x, w.y, { color: w.em ? GOLD : LIGHT, shadow: { color: rgba(VOID, 0.75), dx: 0, dy: w.size * 0.05 } });
      },
    },
    captionStyle: { chip: rgba(VOID, 0.82), color: LIGHT, highlight: GOLD, activeColor: VOID, weight: 700 },

    transition: { type: 'wipe', duration: 1.1, ease: 'ioCubic', angle: 0, feather: 520 },

    sfxPalette: {
      signature: ['swell', 'rumble', 'glassPing'],
      transition: { fx: 'swell', gain: 0.6 },
      title: { fx: 'shine', gain: 0.35 },
      accent: { fx: 'glassPing', gain: 0.4 },
      reverb: { size: 3.0, wet: 0.32 },
      tone: 0.85,
      mood: 'wonder',
    },

    paint,
  });
})(window.Reel);
