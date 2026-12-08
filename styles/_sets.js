/*!
 * styles/_sets.js — the built sets of the realistic renderer: a room, a street, a lab (loaded by styles/realistic.js)
 * ─────────────────────────────────────────────────────────────────────────────
 * A set is three depth layers around the subjects, who stand at the origin facing the lens (+z):
 *   background  walls, a window, facades across the road — far enough to fall out of focus, never empty
 *   middle      props beside and behind the subjects (a sofa, a bench, a lamp post), clear of where they stand
 *   foreground  `fg(k)`: a wall edge, a pillar, a shelf upright close to the lens at one side of the frame, out of focus —
 *               realistic.js places it once per scene from the camera at the scene's middle, so a move shows parallax
 * Floors carry the `ground` patch (realistic.js): contact shadows under whatever stands on them and a planar mirror
 * reflection as strong as the floor is polished. Walls and ceilings never cast a shadow: the key light comes in as if
 * through a large window, like on a sound stage. Every texture is drawn on a canvas from a seed: the same pixels on every
 * run. Each set may name the light it is shot in by default (`light`), the air it holds (`air`) and a practical light.
 *
 *   Reel.real.sets.room · .street · .lab       { about, fog, light, air, build(grp, seed, k), fg(k) }
 *   Reel.real.setKit.texture(k, name, w, h, draw, repeat) → a cached CanvasTexture
 */
(function (R) {
  'use strict';
  const REAL = (R.real = R.real || {});
  REAL.sets = REAL.sets || {};
  const KIT = (REAL.setKit = REAL.setKit || {});
  const TEX = new Map();

  /** A canvas texture, drawn once per name: draw(ctx, w, h, r) with a seeded r(). Repeat is [u, v] tiles over the uv. */
  KIT.texture = function (k, name, w, h, draw, repeat) {
    if (TEX.has(name)) return TEX.get(name);
    const T3 = k.T3,
      c = R.makeCanvas(w, h),
      x = c.getContext('2d');
    draw(x, w, h, k.rng(name.length * 7919 + name.charCodeAt(0)));
    const t = new T3.CanvasTexture(c);
    t.name = name;
    if (T3.SRGBColorSpace) t.colorSpace = T3.SRGBColorSpace;
    t.wrapS = t.wrapT = T3.RepeatWrapping;
    t.anisotropy = 8;
    if (repeat) t.repeat.set(repeat[0], repeat[1]);
    TEX.set(name, t);
    return t;
  };
  // the night rigs light the practicals; by day a lamp is off
  const DARK = { night: 1, aurora: 1, storm: 0.7, dramatic: 0.8, golden: 0.45, dawn: 0.5, studio: 0.6, rembrandt: 0.6, twilight: 0.75 };
  const lampOn = k => (DARK[k.lightName] == null ? 0.15 : DARK[k.lightName]);
  /** How far a set's lamps are on under a rig (0…1): a light track into the night turns them up (stage 17). */
  KIT.lampOn = name => (DARK[name] == null ? 0.15 : DARK[name]);
  /** A lamp's glowing material: built at full and its own (a uid) when the shot changes the lamps over time (k.lamps). */
  const lampMat = (k, spec) => (k.lamps ? Object.assign({}, spec, { uid: 'lamp:' + k.uid }) : spec);

  // ── pieces ───────────────────────────────────────────────────────────────
  /** A box with its base at y0, centred on x, z. A prop casts a shadow unless o.cast is false. */
  function box(k, material, w, h, d, x, y0, z, o = {}) {
    const m = k.mesh(new k.T3.BoxGeometry(w, h, d), material, { at: [x, y0 + h / 2, z], cast: o.cast, rot: o.rot });
    return m;
  }
  /** A box with rounded edges (radius r): a cushion, a sofa, a cabinet — light catches a rounded edge, never a sharp one. */
  function soft(k, material, w, h, d, x, y0, z, r = 0.04, o = {}) {
    const T3 = k.T3,
      g = new T3.BoxGeometry(w, h, d, 8, 8, 8),
      p = g.attributes.position,
      hx = w / 2 - r,
      hy = h / 2 - r,
      hz = d / 2 - r,
      v = new T3.Vector3(),
      c = new T3.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      c.set(Math.max(-hx, Math.min(hx, v.x)), Math.max(-hy, Math.min(hy, v.y)), Math.max(-hz, Math.min(hz, v.z)));
      v.sub(c).normalize().multiplyScalar(r).add(c);
      p.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals();
    return k.mesh(g, material, { at: [x, y0 + h / 2, z], cast: o.cast, rot: o.rot });
  }
  function cyl(k, material, r0, r1, h, x, y0, z, o = {}) {
    return k.mesh(new k.T3.CylinderGeometry(r0, r1, h, o.seg || 24, 1, !!o.open), material, { at: [x, y0 + h / 2, z], cast: o.cast });
  }
  /** A wall: a slab from x0 to x1 at z (facing +z), 0…height, with rectangular holes [x, y, w, h]. Never casts. */
  function wall(k, material, x0, x1, z, height, holes = [], depth = 0.14) {
    const T3 = k.T3,
      sh = new T3.Shape();
    sh.moveTo(x0, 0);
    sh.lineTo(x1, 0);
    sh.lineTo(x1, height);
    sh.lineTo(x0, height);
    sh.lineTo(x0, 0);
    for (const [x, y, w, h] of holes) {
      const p = new T3.Path();
      p.moveTo(x - w / 2, y);
      p.lineTo(x - w / 2, y + h);
      p.lineTo(x + w / 2, y + h);
      p.lineTo(x + w / 2, y);
      p.lineTo(x - w / 2, y);
      sh.holes.push(p);
    }
    const g = new T3.ExtrudeGeometry(sh, { depth, bevelEnabled: false });
    // uv in metres (the extrusion's own uv is the shape's x, y): a texture's repeat is tiles per metre
    const m = k.mesh(g, material, { at: [0, 0, z - depth], cast: false });
    return m;
  }
  /** A window in a wall: the frame, the glazing bars, a bright pane behind (the sky or the street beyond). */
  function windowIn(k, x, y, w, h, z, o = {}) {
    const T3 = k.T3,
      g = new T3.Group(),
      frame = k.mat('plastic', { color: o.frame || '#ecebe6', roughness: 0.5, clearcoat: 0.2 }),
      t = 0.06;
    g.add(box(k, frame, w + 2 * t, t, 0.1, x, y - t, z + 0.02, { cast: false }));
    g.add(box(k, frame, w + 2 * t, t, 0.1, x, y + h, z + 0.02, { cast: false }));
    g.add(box(k, frame, t, h, 0.1, x - w / 2 - t / 2, y, z + 0.02, { cast: false }));
    g.add(box(k, frame, t, h, 0.1, x + w / 2 + t / 2, y, z + 0.02, { cast: false }));
    g.add(box(k, frame, 0.035, h, 0.05, x, y, z, { cast: false }));
    for (let i = 1; i < 3; i++) g.add(box(k, frame, w, 0.035, 0.05, x, y + (h * i) / 3, z, { cast: false }));
    // the light outside: brighter at the top, a soft horizon in the lower third
    const sky = k.texture(k, 'window-sky', 64, 256, (c, W, H) => {
      const gr = c.createLinearGradient(0, 0, 0, H);
      gr.addColorStop(0, '#ffffff');
      gr.addColorStop(0.62, '#e9eef2');
      gr.addColorStop(0.7, '#b9c3c4');
      gr.addColorStop(1, '#8f9a96');
      c.fillStyle = gr;
      c.fillRect(0, 0, W, H);
    });
    const pane = new T3.Mesh(new T3.PlaneGeometry(w, h), k.mat('glow', { color: '#000000', emissive: '#ffffff', emissiveIntensity: o.glow || 2.4, emissiveMap: sky, roughness: 1 }));
    pane.position.set(x, y + h / 2, z - 0.12);
    pane.userData.cast = false;
    g.add(pane);
    return g;
  }
  /** A tall drape beside a window: a cloth sheet folded on a sine (a few folds, uneven). */
  function curtain(k, x, y0, w, h, z, color, seed) {
    const T3 = k.T3,
      g = new T3.PlaneGeometry(w, h, 48, 2),
      p = g.attributes.position,
      r = k.rng(seed);
    const ph = r() * 6,
      f = 2.6 + r() * 1.2;
    for (let i = 0; i < p.count; i++) {
      const u = (p.getX(i) + w / 2) / w,
        y = (p.getY(i) + h / 2) / h; // the folds open a little toward the floor
      p.setZ(i, (Math.sin(u * f * Math.PI * 2 + ph) * 0.07 + Math.sin(u * 17 + ph * 2) * 0.012) * (0.75 + 0.35 * (1 - y)));
    }
    g.computeVertexNormals();
    return k.mesh(g, k.mat('cloth', { color, side: 2, weave: 0.4, sheen: 0.6 }), { at: [x, y0 + h / 2, z], cast: false });
  }
  /** Books on a shelf: thin boxes of varied heights and colours, now and then one leaning. */
  function books(k, x0, x1, y0, z, depth, seed) {
    const T3 = k.T3,
      g = new T3.Group(),
      r = k.rng(seed),
      cols = ['#7a2e26', '#2f4b6e', '#c9b27a', '#3d5a3d', '#d9d2c3', '#5b3a5e', '#a65a2a', '#1f2a33', '#8c8c86'];
    for (let x = x0; x < x1 - 0.03; ) {
      const w = 0.022 + r() * 0.03,
        h = 0.17 + r() * 0.12;
      if (r() < 0.08) {
        x += 0.05 + r() * 0.08; // a gap
        continue;
      }
      const b = box(k, k.mat('matte', { color: cols[Math.floor(r() * cols.length)], roughness: 0.7, vary: 0.15, scale: 30 }), w, h, depth * (0.75 + r() * 0.2), x + w / 2, y0, z, { cast: false });
      if (r() < 0.06) b.rotation.z = (r() - 0.5) * 0.3;
      g.add(b);
      x += w + 0.002;
    }
    return g;
  }
  /** A potted plant: a pot and a spray of leaves on arching stems. */
  function plant(k, x, z, size, seed) {
    const T3 = k.T3,
      g = new T3.Group(),
      r = k.rng(seed),
      pot = k.mat('matte', { color: '#b8654a', roughness: 0.8, vary: 0.2, scale: 12, bump: 0.004 }),
      leaf = k.mat('leaf', { color: '#3e6b35' });
    g.add(cyl(k, pot, 0.16 * size, 0.12 * size, 0.3 * size, x, 0, z));
    const lg = new T3.SphereGeometry(1, 10, 6);
    lg.scale(0.05, 0.004, 0.16);
    for (let i = 0; i < 22; i++) {
      const a = r() * Math.PI * 2,
        h = (0.5 + r() * 0.9) * size,
        l = new T3.Mesh(lg, leaf);
      l.position.set(x + Math.cos(a) * 0.12 * size * (0.4 + r()), 0.3 * size + h * 0.9, z + Math.sin(a) * 0.12 * size * (0.4 + r()));
      l.rotation.set(-0.5 - r() * 0.6, a, (r() - 0.5) * 0.5);
      l.scale.setScalar(size * (0.8 + r() * 0.6));
      l.castShadow = true;
      g.add(l);
    }
    return g;
  }

  // ── the room ─────────────────────────────────────────────────────────────
  const OAK = (c, W, H, r) => {
    // planks 0.18 m × 1.2–2.4 m on a 2.88 m tile: each its own tone, its grain, the seams darker
    const n = 16,
      pw = W / n;
    for (let i = 0; i < n; i++) {
      let y = -r() * H;
      while (y < H) {
        const len = H * (0.42 + r() * 0.4),
          base = 150 + r() * 40,
          tone = `rgb(${base + 22},${base * 0.72},${base * 0.45})`;
        c.fillStyle = tone;
        c.fillRect(i * pw, y, pw, len);
        for (let gk = 0; gk < 26; gk++) {
          const gx = i * pw + r() * pw,
            a = 0.05 + r() * 0.1;
          c.strokeStyle = `rgba(70,40,20,${a})`;
          c.lineWidth = 0.6 + r() * 1.4;
          c.beginPath();
          c.moveTo(gx, y);
          for (let s = 0; s <= 8; s++) c.lineTo(gx + Math.sin(s * 0.9 + gk) * 1.6 * r(), y + (len * s) / 8);
          c.stroke();
        }
        c.fillStyle = 'rgba(40,22,10,0.55)';
        c.fillRect(i * pw, y + len - 1.5, pw, 1.5);
        y += len;
      }
      c.fillStyle = 'rgba(40,22,10,0.5)';
      c.fillRect(i * pw, 0, 1.5, H);
    }
  };
  REAL.sets.room = {
    about: 'a living room: an oak floor that reflects, a window with drapes, a sofa, a lamp, books and a plant; dust in the light',
    fog: 0.004,
    light: 'window',
    air: 'dust',
    // stage 16: the sofa's two places (the cushions below: x = sofaX ± 0.48, top 0.6, the pillows' front, the seat's edge)
    seats: [-2.78, -1.82].map(x => ({ x, y: 0.6, back: -3.72, front: -3.11, soft: true, about: 'the sofa' })),
    build(grp, seed, k) {
      const T3 = k.T3,
        r = k.rng(seed + 7),
        oak = k.texture(k, 'room-oak', 1024, 1024, OAK, [60 / 2.88, 60 / 2.88]),
        plaster = k.mat('matte', { color: '#d8cfc2', roughness: 0.92, bump: 0.003, scale: 6, vary: 0.06 }),
        backZ = -4.2;
      grp.add(k.floor(k.mat('matte', { map: oak, roughness: 0.38, clearcoat: 0.55, clearcoatRoughness: 0.22, world: 1, vary: 0.06, scale: 4, patch: 'ground', mirror: 0.4 }), 60));
      // the back wall with a window right of centre, the side walls and the ceiling (none of them cast a shadow)
      grp.add(wall(k, plaster, -12, 12, backZ, 3.2, [[1.7, 0.85, 1.5, 1.75]]));
      grp.add(windowIn(k, 1.7, 0.85, 1.5, 1.75, backZ - 0.02));
      grp.add(curtain(k, 0.58, 0.02, 0.7, 3.1, backZ + 0.14, '#a89478', seed + 1));
      grp.add(curtain(k, 2.82, 0.02, 0.7, 3.1, backZ + 0.14, '#a89478', seed + 2));
      for (const s of [-1, 1]) {
        const sw = k.mesh(new T3.BoxGeometry(0.14, 3.2, 40), plaster, { at: [s * 7.5, 1.6, backZ + 20], cast: false });
        grp.add(sw);
      }
      grp.add(k.mesh(new T3.BoxGeometry(15, 0.1, 40), k.mat('matte', { color: '#cfc7bb', roughness: 0.95, emissive: '#cfc7bb', emissiveIntensity: 0.16 }), { at: [0, 3.25, backZ + 20], cast: false })); // lit by the floor's bounce
      grp.add(box(k, k.mat('matte', { color: '#efece6', roughness: 0.6 }), 24, 0.11, 0.02, 0, 0, backZ + 0.01, { cast: false })); // the skirting
      // the middle layer: a sofa against the wall at the left, a lamp, a bookcase at the right, a plant, a picture
      const fabric = k.mat('cloth', { color: '#6d7b78', weave: 0.5 }),
        sofaX = -2.3,
        sz = backZ + 0.55;
      for (const dx of [-0.48, 0.48]) grp.add(soft(k, fabric, 0.94, 0.3, 0.84, sofaX + dx, 0.3, sz + 0.12, 0.07)); // the seat cushions
      grp.add(soft(k, fabric, 2.1, 0.2, 0.9, sofaX, 0.12, sz + 0.1, 0.05));
      grp.add(soft(k, fabric, 2.1, 0.62, 0.24, sofaX, 0.3, sz - 0.26, 0.09));
      for (const dx of [-1.05, 1.05]) grp.add(soft(k, fabric, 0.22, 0.6, 0.94, sofaX + dx, 0.12, sz + 0.1, 0.09));
      for (const dx of [-0.5, 0.5]) grp.add(soft(k, k.mat('cloth', { color: '#c9b38f', weave: 0.6 }), 0.44, 0.4, 0.16, sofaX + dx, 0.6, sz - 0.08, 0.07, { rot: [0.25, 0, (dx > 0 ? -1 : 1) * 0.12] }));
      const wood = k.mat('matte', { color: '#4a3324', roughness: 0.55, clearcoat: 0.3, vary: 0.2, scale: 20 });
      for (const dx of [-0.95, 0.95]) grp.add(box(k, wood, 0.05, 0.12, 0.05, sofaX + dx, 0, sz + 0.45));
      // the picture over the sofa: a frame and a soft abstract canvas
      const art = k.texture(k, 'room-art', 256, 192, (c, W, H, rr) => {
        c.fillStyle = '#e8dccb';
        c.fillRect(0, 0, W, H);
        for (let i = 0; i < 7; i++) {
          c.fillStyle = ['#c46a4a', '#3e5c76', '#d9b45a', '#7a8c6e', '#2b2b2b'][i % 5];
          c.globalAlpha = 0.55 + rr() * 0.4;
          c.beginPath();
          c.ellipse(rr() * W, rr() * H, 20 + rr() * 60, 12 + rr() * 40, rr() * 3, 0, Math.PI * 2);
          c.fill();
        }
        c.globalAlpha = 1;
      });
      grp.add(box(k, k.mat('matte', { color: '#1c1a18', roughness: 0.5 }), 1.04, 0.78, 0.04, sofaX, 1.32, backZ + 0.02, { cast: false }));
      const canvas = new T3.Mesh(new T3.PlaneGeometry(0.96, 0.7), k.mat('matte', { map: art, roughness: 0.85 }));
      canvas.position.set(sofaX, 1.71, backZ + 0.045);
      grp.add(canvas);
      // a floor lamp between the sofa and the window: a steel pole, a linen shade lit from inside (the practical)
      const lx = -0.7,
        lz = backZ + 0.5,
        on = k.lamps ? 1 : lampOn(k);
      grp.add(cyl(k, k.mat('steel', { roughness: 0.35 }), 0.16, 0.16, 0.025, lx, 0, lz));
      grp.add(cyl(k, k.mat('steel', { roughness: 0.35 }), 0.012, 0.012, 1.48, lx, 0.02, lz));
      const shadeM = k.mat('glow', lampMat(k, { color: '#d8c8a8', emissive: '#ffcf8a', emissiveIntensity: 0.25 + 2.6 * on, roughness: 0.9, side: 2 }));
      grp.add(cyl(k, shadeM, 0.15, 0.22, 0.3, lx, 1.4, lz, { open: true, cast: false }));
      k.practical({ color: '#ffc982', intensity: 1.6 * on, at: [lx, 1.52, lz], ...(k.lamps ? { glow: [{ mat: shadeM, off: 0.25, on: 2.85 }], level: lampOn(k) } : {}) });
      // a bookcase at the right of the window
      const bx = 4.0,
        bw = 1.3,
        bd = 0.32,
        bz = backZ + bd / 2 + 0.01;
      grp.add(box(k, wood, bw, 2.1, 0.02, bx, 0, backZ + 0.02, { cast: false }));
      for (const sx of [-1, 1]) grp.add(box(k, wood, 0.03, 2.1, bd, bx + (sx * (bw - 0.03)) / 2, 0, bz));
      for (let i = 0; i < 5; i++) {
        grp.add(box(k, wood, bw, 0.025, bd, bx, 0.06 + i * 0.5, bz));
        if (i < 4) grp.add(books(k, bx - bw / 2 + 0.04, bx + bw / 2 - 0.04, 0.085 + i * 0.5, bz, bd, seed + 10 + i));
      }
      grp.add(plant(k, 3.0, backZ + 0.7, 1.25, seed + 30));
      grp.add(plant(k, -4.6, backZ + 1.2, 1.5, seed + 31));
    },
    // a door jamb close to the lens: the edge of a wall, its painted trim
    fg(k) {
      const g = new k.T3.Group(),
        paint = k.mat('matte', { color: '#cdc4b6', roughness: 0.9 }),
        trim = k.mat('plastic', { color: '#f2efe8', roughness: 0.45, clearcoat: 0.2 });
      g.add(box(k, paint, 3, 4, 0.14, 1.5 + 0.09, 0, 0, { cast: false }));
      g.add(box(k, trim, 0.09, 4, 0.18, 0.045, 0, 0, { cast: false }));
      return g;
    },
  };

  // ── the lab ──────────────────────────────────────────────────────────────
  const TILES = (c, W, H) => {
    const n = 8,
      s = W / n;
    c.fillStyle = '#a9adb0';
    c.fillRect(0, 0, W, H);
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const g = c.createLinearGradient(i * s, j * s, i * s + s, j * s + s);
        g.addColorStop(0, '#f4f6f7');
        g.addColorStop(1, '#e6eaec');
        c.fillStyle = g;
        c.fillRect(i * s + 2, j * s + 2, s - 4, s - 4);
      }
  };
  /** Glass: a clear shell over a coloured liquid. */
  function vessel(k, kind, x, y0, z, size, liquid) {
    const T3 = k.T3,
      g = new T3.Group(),
      glass = k.mat('plastic', { color: '#cfe3ea', roughness: 0.04, clearcoat: 1, clearcoatRoughness: 0.03, transparent: true, opacity: 0.5, env: true }),
      fill = liquid ? k.mat('plastic', { color: liquid, roughness: 0.1, clearcoat: 0.8, transparent: true, opacity: 0.92 }) : null;
    let prof;
    if (kind === 'flask') prof = [[0, 0], [0.5, 0], [0.55, 0.05], [0.5, 0.15], [0.14, 0.62], [0.12, 0.95], [0.14, 1]];
    else if (kind === 'bottle') prof = [[0, 0], [0.4, 0], [0.42, 0.04], [0.42, 0.66], [0.2, 0.8], [0.16, 1]];
    else prof = [[0, 0], [0.42, 0], [0.44, 0.03], [0.44, 1], [0.47, 1]]; // a beaker
    const pts = prof.map(([px, py]) => new T3.Vector2(px * size, py * size * 1.4));
    const shell = new T3.Mesh(new T3.LatheGeometry(pts, 28), glass);
    shell.position.set(x, y0, z);
    shell.userData.cast = false;
    g.add(shell);
    if (fill) {
      const lv = 0.38,
        lp = prof.filter(p => p[1] <= lv).map(([px, py]) => new T3.Vector2(px * size * 0.94, py * size * 1.4));
      lp.push(new T3.Vector2(0, lv * size * 1.4));
      const liq = new T3.Mesh(new T3.LatheGeometry(lp, 24), fill);
      liq.position.set(x, y0 + 0.003, z);
      liq.userData.cast = false;
      g.add(liq);
    }
    return g;
  }
  REAL.sets.lab = {
    about: 'a laboratory: a white epoxy floor that reflects, tiled walls, a bench of glassware, shelves of bottles, light panels',
    fog: 0.004,
    light: 'lab',
    air: 'dust',
    // stage 16: the stool by the island (a seat without a back) and the back bench's front edge to lean on (its resin top)
    seats: [{ x: 2.35, z: -1.0, y: 0.7, back: null, front: -0.83, about: 'the stool' }],
    leans: [-0.55, 0.55].map(x => ({ x, z: -3.3, y: 0.935, about: 'the bench' })),
    build(grp, seed, k) {
      const T3 = k.T3,
        r = k.rng(seed + 3),
        tiles = k.texture(k, 'lab-tiles', 512, 512, TILES),
        backZ = -4.0;
      tiles.repeat.set(1 / 1.2, 1 / 1.2); // the wall's uv is in metres: a 1.2 m tile of 8 × 8
      const tileM = k.mat('plastic', { map: tiles, roughness: 0.3, clearcoat: 0.35, clearcoatRoughness: 0.2 });
      grp.add(k.floor(k.mat('plastic', { color: '#b7bdc2', roughness: 0.3, clearcoat: 0.7, clearcoatRoughness: 0.15, world: 1, vary: 0.05, scale: 3, patch: 'ground', mirror: 0.6 }), 60));
      grp.add(wall(k, tileM, -12, 12, backZ, 3.4));
      for (const s of [-1, 1]) grp.add(k.mesh(new T3.BoxGeometry(0.14, 3.4, 40), tileM, { at: [s * 7, 1.7, backZ + 20], cast: false }));
      grp.add(k.mesh(new T3.BoxGeometry(14, 0.1, 40), k.mat('matte', { color: '#e4e7e9', roughness: 0.9, emissive: '#e4e7e9', emissiveIntensity: 0.22 }), { at: [0, 3.45, backZ + 20], cast: false })); // lit by the floor's bounce
      // the light panels in the ceiling, rows into the distance
      const panel = k.mat('glow', { color: '#000000', emissive: '#f4f8ff', emissiveIntensity: 3.2, roughness: 1 });
      for (let z = backZ + 1; z < backZ + 20; z += 2.6)
        for (const x of [-1.8, 1.8]) {
          const p = k.mesh(new T3.BoxGeometry(1.2, 0.02, 0.6), panel, { at: [x, 3.39, z], cast: false });
          grp.add(p);
        }
      // the back bench: white cabinets, a black resin top, glassware; shelves above with bottles
      const white = k.mat('plastic', { color: '#eef0f1', roughness: 0.42, clearcoat: 0.25 }),
        resin = k.mat('plastic', { color: '#1b1d20', roughness: 0.28, clearcoat: 0.6, clearcoatRoughness: 0.2 }),
        steel = k.mat('steel', { roughness: 0.32 }),
        bz = backZ + 0.36;
      for (let x = -5.5; x < 5.6; x += 0.62) {
        grp.add(soft(k, white, 0.6, 0.86, 0.6, x, 0.04, bz, 0.015));
        grp.add(box(k, steel, 0.24, 0.012, 0.02, x, 0.78, bz + 0.305, { cast: false }));
      }
      grp.add(box(k, k.mat('matte', { color: '#2a2c2f' }), 11.6, 0.04, 0.56, 0, 0, bz - 0.02, { cast: false })); // the toe kick
      grp.add(box(k, resin, 11.8, 0.035, 0.68, 0, 0.9, bz));
      const liquids = ['#3da5d9', '#e3b23c', '#8fd16a', null, '#e2605a', '#b48ee0', null],
        kinds = ['beaker', 'flask', 'bottle'];
      for (let x = -5.2; x < 5.3; x += 0.28 + r() * 0.42) {
        if (Math.abs(x - 0.0) < 0.5 && r() < 0.6) continue;
        grp.add(vessel(k, kinds[Math.floor(r() * 3)], x, 0.935, bz + (r() - 0.5) * 0.3, 0.09 + r() * 0.08, liquids[Math.floor(r() * liquids.length)]));
      }
      // a microscope at the bench, right of centre
      const dark = k.mat('plastic', { color: '#2b2e33', roughness: 0.35, clearcoat: 0.4 });
      grp.add(box(k, dark, 0.22, 0.04, 0.28, 1.3, 0.935, bz));
      grp.add(box(k, dark, 0.05, 0.32, 0.06, 1.3, 0.97, bz - 0.1, { rot: [0.25, 0, 0] }));
      grp.add(cyl(k, k.mat('steel'), 0.022, 0.022, 0.2, 1.3, 1.2, bz - 0.02));
      for (let i = 0; i < 2; i++) {
        const sy = 1.55 + i * 0.5;
        grp.add(box(k, steel, 10.5, 0.02, 0.28, 0, sy, backZ + 0.15));
        for (let x = -5; x < 5.1; x += 0.11 + r() * 0.2) if (r() < 0.75) grp.add(vessel(k, 'bottle', x, sy + 0.01, backZ + 0.15 + (r() - 0.5) * 0.08, 0.05 + r() * 0.03, ['#8a5a2a', '#e8f0f2', '#2f6f5a', '#c8a050'][Math.floor(r() * 4)]));
      }
      // an island bench into the room at the right, a stool, a fume hood far left
      grp.add(box(k, white, 0.7, 0.86, 2.4, 3.1, 0.04, -1.6));
      grp.add(box(k, resin, 0.8, 0.035, 2.5, 3.1, 0.9, -1.6));
      for (let i = 0; i < 4; i++) grp.add(vessel(k, kinds[i % 3], 3.0 + (r() - 0.5) * 0.3, 0.935, -2.5 + i * 0.55, 0.1 + r() * 0.06, liquids[(i * 3) % liquids.length]));
      grp.add(cyl(k, steel, 0.17, 0.17, 0.04, 2.35, 0.66, -1.0));
      grp.add(cyl(k, steel, 0.018, 0.12, 0.66, 2.35, 0, -1.0));
      const hood = new T3.Group();
      hood.add(box(k, white, 1.6, 2.3, 0.75, -4.6, 0, backZ + 0.45));
      hood.add(new T3.Mesh(new T3.PlaneGeometry(1.4, 0.8), k.mat('glow', { color: '#000000', emissive: '#eaf4ff', emissiveIntensity: 1.4 })));
      hood.children[1].position.set(-4.6, 1.45, backZ + 0.83);
      grp.add(hood);
    },
    // a steel shelving upright close to the lens, a flask on its shelf
    fg(k) {
      const g = new k.T3.Group(),
        steel = k.mat('steel', { roughness: 0.3 });
      g.add(box(k, steel, 0.05, 4, 0.05, 0.025, 0, 0, { cast: false }));
      for (const y of [0.9, 1.45]) g.add(box(k, steel, 0.6, 0.02, 0.4, 0.3, y, 0, { cast: false }));
      g.add(vessel(k, 'flask', 0.18, 1.47, 0, 0.11, '#3da5d9'));
      g.add(vessel(k, 'beaker', 0.36, 0.92, 0.04, 0.09, '#e3b23c'));
      return g;
    },
  };

  // ── the street ───────────────────────────────────────────────────────────
  const ASPHALT = (c, W, H, r) => {
    c.fillStyle = '#3a3b3d';
    c.fillRect(0, 0, W, H);
    for (let i = 0; i < 9000; i++) {
      const v = 40 + r() * 50;
      c.fillStyle = `rgba(${v},${v},${v + 3},0.5)`;
      c.fillRect(r() * W, r() * H, 1 + r() * 2, 1 + r() * 2);
    }
    for (let i = 0; i < 5; i++) {
      // tar seams
      c.strokeStyle = 'rgba(15,15,17,0.5)';
      c.lineWidth = 2 + r() * 3;
      c.beginPath();
      let x = r() * W;
      c.moveTo(x, 0);
      for (let y = 0; y <= H; y += 32) c.lineTo((x += (r() - 0.5) * 18), y);
      c.stroke();
    }
  };
  const SLABS = (c, W, H, r) => {
    const n = 4,
      s = W / n;
    c.fillStyle = '#6b6966';
    c.fillRect(0, 0, W, H);
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const v = 150 + r() * 22;
        c.fillStyle = `rgb(${v},${v - 3},${v - 8})`;
        c.fillRect(i * s + 2, j * s + 2, s - 4, s - 4);
        for (let q = 0; q < 220; q++) {
          const u = v - 30 + r() * 50;
          c.fillStyle = `rgba(${u},${u},${u},0.35)`;
          c.fillRect(i * s + r() * s, j * s + r() * s, 2, 2);
        }
      }
  };
  /** A building front: a brick or plaster face, rows of inset windows (some lit at night), a shopfront at street level. */
  function facade(k, x0, w, h, z, seed, on) {
    const T3 = k.T3,
      g = new T3.Group(),
      r = k.rng(seed),
      tone = ['#8a4b3a', '#b9a58c', '#6f6a63', '#a3664a', '#c9c2b4', '#4f5a63'][Math.floor(r() * 6)],
      face = k.mat('matte', { color: tone, roughness: 0.9, bump: 0.01, scale: 2.5, vary: 0.18 }),
      glass = k.mat('plastic', { color: '#1a2128', roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.05, env: true }),
      lit = k.mat('glow', { color: '#000000', emissive: '#ffc98a', emissiveIntensity: 0.7, roughness: 1 }),
      inside = k.texture(k, 'street-shop', 64, 256, (c, W, H) => {
        const gr = c.createLinearGradient(0, 0, 0, H);
        gr.addColorStop(0, '#fff2dc');
        gr.addColorStop(0.45, '#d9b98f');
        gr.addColorStop(1, '#3b2c20');
        c.fillStyle = gr;
        c.fillRect(0, 0, W, H);
      }),
      shop = k.mat('glow', { color: '#000000', emissive: '#ffffff', emissiveMap: inside, emissiveIntensity: 0.5, roughness: 1 }),
      sill = k.mat('matte', { color: '#d8d2c6', roughness: 0.8 });
    const cols = Math.max(2, Math.round(w / 2.2)),
      rows = Math.max(2, Math.floor((h - 4.2) / 3.1));
    const holes = [];
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < cols; i++) holes.push([x0 + ((i + 0.5) * w) / cols, 4.4 + j * 3.1, 1.1, 1.7]);
    holes.push([x0 + w / 2, 0.0, w - 1.2, 3.2]); // the shopfront
    g.add(wall(k, face, x0, x0 + w, z, h, holes, 0.4));
    for (const [x, y, ww, hh] of holes) {
      const isShop = hh > 3,
        isLit = isShop ? on > 0.3 : r() < on * 0.55;
      const pane = k.mesh(new T3.PlaneGeometry(ww, hh), isLit ? (isShop ? shop : lit) : glass, { at: [x, y + hh / 2, z - 0.3], cast: false });
      g.add(pane);
      if (!isShop) g.add(box(k, sill, ww + 0.2, 0.08, 0.16, x, y - 0.08, z + 0.02, { cast: false }));
      else
        for (let mx = x - ww / 2 + 1.4; mx < x + ww / 2 - 0.3; mx += 1.4) g.add(box(k, k.mat('metal', { color: '#1e2124', roughness: 0.4, metalness: 0.7 }), 0.07, hh, 0.08, mx, y, z - 0.26, { cast: false }));
    }
    // an awning over the shop
    const aw = k.mesh(new T3.BoxGeometry(w - 1.0, 0.06, 1.3), k.mat('cloth', { color: ['#2f4b3a', '#7a2e26', '#2f3e5e'][Math.floor(r() * 3)], weave: 0.5 }), { at: [x0 + w / 2, 3.35, z + 0.6], cast: false, rot: [0.22, 0, 0] });
    g.add(aw);
    g.add(box(k, k.mat('matte', { color: '#2a2a2a' }), w, 0.3, 0.5, x0 + w / 2, h - 0.3, z + 0.1, { cast: false })); // the cornice
    return g;
  }
  function lampPost(k, x, z, on, glowAt, heads) {
    const T3 = k.T3,
      g = new T3.Group(),
      iron = k.mat('metal', { color: '#2a2e31', roughness: 0.5, metalness: 0.6 });
    g.add(cyl(k, iron, 0.09, 0.12, 0.5, x, 0, z));
    g.add(cyl(k, iron, 0.045, 0.06, 4.6, x, 0.5, z));
    g.add(box(k, iron, 0.06, 0.06, 0.9, x, 5.0, z + 0.42));
    const head = k.mat('glow', lampMat(k, { color: '#1a1a1a', emissive: '#ffd59a', emissiveIntensity: 0.1 + 3 * on, roughness: 0.6 }));
    g.add(box(k, head, 0.32, 0.1, 0.46, x, 4.86, z + 0.82, { cast: false }));
    if (heads && !heads.includes(head)) heads.push(head);
    if (glowAt) glowAt([x, 4.8, z + 0.82]);
    return g;
  }
  REAL.sets.street = {
    about: 'a city street: a pavement of concrete slabs, the kerb, an asphalt road (wet and mirroring in the rain), shopfronts and facades across it, lamp posts, a bench, a tree',
    fog: 0.007,
    // stage 16: the bench's two places (bx = −2.6 ± 0.45, the slats' top 0.48, the backrest's front, the seat's edge)
    seats: [-3.05, -2.15].map(x => ({ x, y: 0.48, back: -2.235, front: -1.74, about: 'the bench' })),
    build(grp, seed, k) {
      const T3 = k.T3,
        r = k.rng(seed + 11),
        wet = k.sh.particles.some(p => p.type === 'rain') || !!k.wetting, // rain that starts (stage 17): built wet, dried per frame
        on = lampOn(k),
        posts = k.lamps ? 1 : on, // the lamp posts' heads: at full when the shot switches them (or a light track turns them up)
        heads = [],
        slabs = k.texture(k, 'street-slabs', 512, 512, SLABS, [60 / 2.4, 60 / 2.4]),
        asphalt = k.texture(k, 'street-asphalt', 512, 512, ASPHALT, [8, 8]);
      // the pavement (where the subjects stand) ends at the kerb, 3 m behind them; the road is 12 cm lower
      const dyn = k.wetting ? { uid: 'wet:' + k.uid } : {};
      const pave = k.floor(k.mat('matte', Object.assign({ map: slabs, roughness: wet ? 0.35 : 0.85, clearcoat: wet ? 0.6 : 0, clearcoatRoughness: 0.2, world: 1, vary: 0.1, scale: 3, patch: 'ground', mirror: wet ? 0.45 : 0.04 }, dyn)), 60);
      pave.geometry = pave.geometry.clone();
      pave.geometry.translate(0, 0, 27); // the plane spans z −3 … 57
      grp.add(pave);
      grp.add(box(k, k.mat('matte', { color: '#8f8c86', roughness: 0.8, vary: 0.15, scale: 4 }), 60, 0.12, 0.3, 0, -0.12, -3.0, { cast: false })); // the kerb
      const road = k.floor(k.mat('matte', Object.assign({ map: asphalt, roughness: wet ? 0.2 : 0.9, clearcoat: wet ? 1 : 0, clearcoatRoughness: 0.1, world: 1, patch: 'ground', mirror: wet ? 0.85 : 0.02 }, dyn)), 60);
      if (k.wetting)
        k.wets([
          { mat: pave.material, dry: { roughness: 0.85, clearcoat: 0, mirror: 0.04 }, wet: { roughness: 0.35, clearcoat: 0.6, mirror: 0.45 } },
          { mat: road.material, dry: { roughness: 0.9, clearcoat: 0, mirror: 0.02 }, wet: { roughness: 0.2, clearcoat: 1, mirror: 0.85 } },
        ]);
      road.geometry = road.geometry.clone();
      road.geometry.translate(0, -0.12, -33.15); // z −63 … −3.15
      grp.add(road);
      // lane markings: dashes down the middle of the road
      const paint = k.mat('matte', { color: '#e8e2cf', roughness: 0.7 });
      for (let x = -30; x < 30; x += 4.5) grp.add(box(k, paint, 2.2, 0.004, 0.14, x, -0.12, -8.2, { cast: false }));
      // the far side: a row of facades, a second row beyond the cross street
      let x = -32;
      let n = 0;
      while (x < 32) {
        const w = 6 + r() * 5,
          h = 10 + r() * 9;
        grp.add(facade(k, x, w, h, -13.5 - r() * 0.6, seed + 40 + n++, on));
        x += w + 0.05;
      }
      // the near side's furniture: lamp posts on the kerb, a bench, a bin, a tree in a pit, bollards
      let glow = null;
      grp.add(lampPost(k, -3.4, 1.6, posts, at => (glow = at), heads));
      for (const lx of [6.5, 17.5, -15.5]) grp.add(lampPost(k, lx, -2.6, posts, null, heads));
      if (k.lamps && glow) k.practical({ color: '#ffcf92', intensity: 26, at: glow, glow: heads.map(m => ({ mat: m, off: 0.1, on: 3.1 })), level: on, gate: 0.3 });
      else if (on > 0.3 && glow) k.practical({ color: '#ffcf92', intensity: 26 * on, at: glow });
      const wood = k.mat('matte', { color: '#6a4a32', roughness: 0.7, vary: 0.2, scale: 20 }),
        iron = k.mat('metal', { color: '#22262a', roughness: 0.5, metalness: 0.6 });
      const bx = -2.6,
        bz = -2.0;
      for (let i = 0; i < 4; i++) grp.add(box(k, wood, 1.8, 0.04, 0.1, bx, 0.44, bz - 0.15 + i * 0.12));
      for (let i = 0; i < 3; i++) grp.add(box(k, wood, 1.8, 0.1, 0.03, bx, 0.6 + i * 0.13, bz - 0.25, { rot: [-0.15, 0, 0] }));
      for (const dx of [-0.8, 0.8]) grp.add(box(k, iron, 0.05, 0.44, 0.5, bx + dx, 0, bz));
      grp.add(cyl(k, k.mat('metal', { color: '#2d3a33', roughness: 0.45, metalness: 0.5 }), 0.24, 0.22, 0.85, 2.4, 0, -2.3));
      // a tree: a trunk and a crown of lumps
      const bark = k.mat('rock', { color: '#4a3e34', scale: 6, bump: 0.03 }),
        crown = k.mat('leaf', { color: '#4d7038' });
      grp.add(cyl(k, bark, 0.12, 0.16, 3.4, 10.5, 0, -2.4));
      for (let i = 0; i < 7; i++) {
        const l = k.lump(crown, r, 0.9 + r() * 0.6, 0.85);
        l.position.set(10.5 + (r() - 0.5) * 1.8, 4.0 + r() * 1.4, -2.4 + (r() - 0.5) * 1.6);
        grp.add(l);
      }
      for (const bxx of [-7.5, -8.5, 4.5]) grp.add(cyl(k, iron, 0.07, 0.07, 0.9, bxx, 0, -2.75));
    },
    // the corner of a building close to the lens: a pillar of stone, a drainpipe down its edge
    fg(k) {
      const g = new k.T3.Group();
      g.add(box(k, k.mat('matte', { color: '#9a9184', roughness: 0.9, bump: 0.01, scale: 3, vary: 0.2 }), 3, 8, 0.5, 1.5 + 0.08, 0, 0, { cast: false }));
      g.add(cyl(k, k.mat('metal', { color: '#3a3f44', roughness: 0.45, metalness: 0.6 }), 0.05, 0.05, 8, 0.05, 0, 0.3, { cast: false }));
      return g;
    },
  };
})(typeof window !== 'undefined' ? window.Reel : globalThis.Reel);
