/*!
 * styles/_models.js — the realistic object library (loaded by styles/realistic.js)
 * ─────────────────────────────────────────────────────────────────────────────
 * Organic subjects are *sculpted*, not drawn: each one is a handful of soft primitives (ellipsoids, capsules,
 * cones) blended into one signed distance field, turned into a smooth mesh once (surface nets), coloured per
 * vertex and given a physically based material. No model files, no network: the same code gives the same mesh.
 *
 *   Reel.real.sculpt({ parts: [...], res })     → { geometry-ready arrays }      the sculpting kit
 *   Reel.real.subject('penguin', { about, height, build })                        a subject a shot can name
 *
 * A part:  { s: 'ell' | 'cap' | 'sph' | 'box', at, r, to, rot, color, k, cut, paint, mirror, limb }
 *   ell   ellipsoid at `at` with radii `r` [x, y, z], optionally rotated by `rot` [x, y, z] (radians)
 *   cap   a rounded cone from `at` to `to`, radius r[0] → r[1]
 *   sph   a sphere;  box  a rounded box (r = half sizes, `round`)
 *   k     how softly it melts into what is already there (default 0.06)
 *   cut   carve it out instead of adding it;  paint  colour only: tint the surface inside it, change no shape
 *   mirror  also at −x;  limb: n  parts of one limb melt into the body but never into another limb (fingers)
 *
 * Subjects face +z (toward the camera), stand on y = 0 and are `height` tall.
 */
(function (R) {
  'use strict';
  const REAL = (R.real = R.real || {});
  for (const k of ['subjects', 'sets', 'lights', 'particles', 'moves', 'looks']) REAL[k] = REAL[k] || {};
  REAL.subject = REAL.subject || ((name, def) => ((REAL.subjects[name] = Object.assign({ name }, def)), def));
  const { lerp, clamp, noise, PI } = R,
    R2 = R;

  // ── the sculpting kit ────────────────────────────────────────────────────
  const hex = c => {
    const n = parseInt(c.slice(1), 16);
    // sRGB → linear, the space vertex colours are in
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(v => Math.pow(v / 255, 2.2));
  };
  function prep(parts) {
    const out = [];
    for (const p of parts) {
      for (const sx of p.mirror ? [1, -1] : [1]) {
        // one shape for every part (the same keys in the same order): the field's loop stays fast in the JIT
        const q = { s: p.s, at: [p.at[0] * sx, p.at[1], p.at[2]], r: p.r, to: null, k: p.k == null ? 0.06 : p.k, cut: !!p.cut, paint: p.paint || 0, blend: p.blend || 0, round: p.round || 0, limb: null, col: p.color ? hex(p.color) : null, m: null, d: null, dd: 0, r2: null, r4: null, bc: null, br: 0 };
        if (p.to) q.to = [p.to[0] * sx, p.to[1], p.to[2]];
        if (p.limb != null && p.mirror) q.limb = p.limb * 2 + (sx < 0 ? 1 : 0);
        else if (p.limb != null) q.limb = p.limb * 2;
        if (p.rot) {
          // inverse rotation (rows of the transposed XYZ matrix), mirrored with the part
          const [a, b, c] = [p.rot[0], p.rot[1] * sx, p.rot[2] * sx],
            ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cc = Math.cos(c), sc = Math.sin(c); // prettier-ignore
          q.m = [cb * cc, sa * sb * cc + ca * sc, -ca * sb * cc + sa * sc, -cb * sc, -sa * sb * sc + ca * cc, ca * sb * sc + sa * cc, sb, -sa * cb, ca * cb];
        }
        if (q.s === 'cap') {
          const d = [q.to[0] - q.at[0], q.to[1] - q.at[1], q.to[2] - q.at[2]];
          q.d = d;
          q.dd = d[0] * d[0] + d[1] * d[1] + d[2] * d[2] || 1e-9;
        }
        if (q.s === 'ell') (q.r2 = q.r.map(v => v * v)), (q.r4 = q.r.map(v => v ** 4));
        // a bounding sphere (for the narrow band's culling)
        if (q.s === 'cap') (q.bc = [q.at[0] + q.d[0] / 2, q.at[1] + q.d[1] / 2, q.at[2] + q.d[2] / 2]), (q.br = Math.sqrt(q.dd) / 2 + Math.max(q.r[0], q.r[1]));
        else (q.bc = q.at), (q.br = q.s === 'sph' ? q.r : q.s === 'ell' ? Math.max(...q.r) : Math.hypot(q.r[0], q.r[1], q.r[2]));
        out.push(q);
      }
    }
    return out;
  }
  function dist(q, x, y, z) {
    let px = x - q.at[0],
      py = y - q.at[1],
      pz = z - q.at[2];
    if (q.m) {
      const m = q.m,
        a = m[0] * px + m[1] * py + m[2] * pz,
        b = m[3] * px + m[4] * py + m[5] * pz,
        c = m[6] * px + m[7] * py + m[8] * pz;
      px = a;
      py = b;
      pz = c;
    }
    if (q.s === 'sph') return Math.sqrt(px * px + py * py + pz * pz) - q.r;
    if (q.s === 'ell') {
      const r = q.r,
        r2 = q.r2, // r², r⁴ cached by prep (the same numbers, computed once)
        r4 = q.r4,
        k0 = Math.sqrt((px * px) / r2[0] + (py * py) / r2[1] + (pz * pz) / r2[2]),
        k1 = Math.sqrt((px * px) / r4[0] + (py * py) / r4[1] + (pz * pz) / r4[2]);
      return k1 < 1e-9 ? -Math.min(r[0], r[1], r[2]) : (k0 * (k0 - 1)) / k1;
    }
    if (q.s === 'cap') {
      const h = clamp((px * q.d[0] + py * q.d[1] + pz * q.d[2]) / q.dd),
        dx = px - q.d[0] * h,
        dy = py - q.d[1] * h,
        dz = pz - q.d[2] * h;
      return Math.sqrt(dx * dx + dy * dy + dz * dz) - lerp(q.r[0], q.r[1], h);
    }
    // box
    const rd = q.round || 0,
      ax = Math.abs(px) - q.r[0] + rd,
      ay = Math.abs(py) - q.r[1] + rd,
      az = Math.abs(pz) - q.r[2] + rd;
    return Math.hypot(Math.max(ax, 0), Math.max(ay, 0), Math.max(az, 0)) + Math.min(Math.max(ax, ay, az), 0) - rd;
  }
  /** The field of a sculpture: distance, and (when `col` is given) the blended colour at that point. */
  function field(parts, x, y, z, col, warp, cull) {
    let body = 1e9,
      best = 1e9,
      r = 0, g = 0, b = 0, ws = 0; // prettier-ignore
    const limbs = {};
    for (const q of parts) {
      if (q.paint) continue;
      if (cull && q.limb == null) {
        // narrow band only: a part whose bounding sphere is too far to change the blend is skipped
        const lb = Math.sqrt((x - q.bc[0]) ** 2 + (y - q.bc[1]) ** 2 + (z - q.bc[2]) ** 2) - q.br;
        if (q.cut ? lb >= q.k - body : lb >= body + q.k) continue;
      }
      const d = dist(q, x, y, z);
      if (q.cut) {
        const h = clamp(0.5 - (0.5 * (body + d)) / q.k); // smooth subtraction
        body = lerp(body, -d, h) + q.k * h * (1 - h);
        continue;
      }
      if (q.limb != null) {
        const L = limbs[q.limb] || (limbs[q.limb] = { d: 1e9, k: q.k });
        const h = clamp(0.5 + (0.5 * (L.d - d)) / 0.03);
        L.d = L.d > 1e8 ? d : lerp(L.d, d, h) - 0.03 * h * (1 - h);
      } else {
        const h = clamp(0.5 + (0.5 * (body - d)) / q.k);
        body = body > 1e8 ? d : lerp(body, d, h) - q.k * h * (1 - h);
      }
      if (col && q.col) {
        const w = Math.exp(-Math.max(d, -0.02) / (q.blend || 0.03));
        r += q.col[0] * w;
        g += q.col[1] * w;
        b += q.col[2] * w;
        ws += w;
      }
    }
    best = body;
    for (const key in limbs) {
      const L = limbs[key],
        h = clamp(0.5 + (0.5 * (body - L.d)) / L.k),
        d = lerp(body, L.d, h) - L.k * h * (1 - h);
      if (d < best) best = d;
    }
    if (warp) best += warp(x, y, z, best);
    if (col) {
      col[0] = r / (ws || 1);
      col[1] = g / (ws || 1);
      col[2] = b / (ws || 1);
      for (const q of parts) {
        if (!q.paint) continue;
        const w = clamp(0.5 - dist(q, x, y, z) / (q.blend || 0.03)) * (q.paint === true ? 1 : q.paint);
        if (w > 0) {
          col[0] = lerp(col[0], q.col[0], w);
          col[1] = lerp(col[1], q.col[1], w);
          col[2] = lerp(col[2], q.col[2], w);
        }
      }
    }
    return best;
  }
  /**
   * Sculpt: sample the field on a grid and wrap a smooth skin around it (naive surface nets).
   * Returns { position, normal, color, index } typed arrays. `warp(x, y, z, d)` may add fine relief to the distance;
   * `tint(x, y, z, col)` may adjust the colour of a vertex.
   */
  function sculpt(def) {
    const parts = prep(def.parts),
      res = def.res || 64,
      lo = def.min,
      hi = def.max,
      size = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]],
      cell = Math.max(size[0], size[1], size[2]) / res,
      nx = Math.ceil(size[0] / cell) + 1,
      ny = Math.ceil(size[1] / cell) + 1,
      nz = Math.ceil(size[2] / cell) + 1,
      f = new Float32Array(nx * ny * nz),
      at = (i, j, k) => (k * ny + j) * nx + i;
    if (def.band) narrowBand(parts, def, f, nx, ny, nz, lo, cell);
    else for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) f[at(i, j, k)] = field(parts, lo[0] + i * cell, lo[1] + j * cell, lo[2] + k * cell, null, def.warp);
    const vid = new Int32Array(nx * ny * nz).fill(-1),
      pos = [],
      idx = [];
    // one vertex per cell the surface passes through: the mean of its edge crossings
    const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]]; // prettier-ignore
    const c = new Float32Array(8);
    for (let k = 0; k < nz - 1; k++)
      for (let j = 0; j < ny - 1; j++)
        for (let i = 0; i < nx - 1; i++) {
          let mask = 0;
          for (let n = 0; n < 8; n++) {
            c[n] = f[at(i + (n & 1), j + ((n >> 1) & 1), k + ((n >> 2) & 1))];
            if (c[n] < 0) mask |= 1 << n;
          }
          if (mask === 0 || mask === 255) continue;
          let sx = 0, sy = 0, sz = 0, cnt = 0; // prettier-ignore
          for (const [a, b] of E) {
            if (c[a] < 0 === c[b] < 0) continue;
            const t = c[a] / (c[a] - c[b]);
            sx += lerp(a & 1, b & 1, t);
            sy += lerp((a >> 1) & 1, (b >> 1) & 1, t);
            sz += lerp((a >> 2) & 1, (b >> 2) & 1, t);
            cnt++;
          }
          vid[at(i, j, k)] = pos.length / 3;
          pos.push(lo[0] + (i + sx / cnt) * cell, lo[1] + (j + sy / cnt) * cell, lo[2] + (k + sz / cnt) * cell);
        }
    // one quad per grid edge the surface crosses
    const quad = (a, b, c2, d, flip) => {
      if (a < 0 || b < 0 || c2 < 0 || d < 0) return;
      if (flip) idx.push(a, c2, b, a, d, c2);
      else idx.push(a, b, c2, a, c2, d);
    };
    for (let k = 1; k < nz - 1; k++)
      for (let j = 1; j < ny - 1; j++)
        for (let i = 1; i < nx - 1; i++) {
          const s = f[at(i, j, k)] < 0;
          if (s !== f[at(i + 1, j, k)] < 0) quad(vid[at(i, j - 1, k - 1)], vid[at(i, j, k - 1)], vid[at(i, j, k)], vid[at(i, j - 1, k)], !s);
          if (s !== f[at(i, j + 1, k)] < 0) quad(vid[at(i - 1, j, k - 1)], vid[at(i - 1, j, k)], vid[at(i, j, k)], vid[at(i, j, k - 1)], !s);
          if (s !== f[at(i, j, k + 1)] < 0) quad(vid[at(i - 1, j - 1, k)], vid[at(i, j - 1, k)], vid[at(i, j, k)], vid[at(i - 1, j, k)], !s);
        }
    // normals from the field itself (smooth at any resolution), colours from the parts
    const n = pos.length / 3,
      position = new Float32Array(pos),
      normal = new Float32Array(n * 3),
      color = new Float32Array(n * 3),
      curv = new Float32Array(n),
      col = [0, 0, 0],
      e = cell * 0.6;
    for (let v = 0; v < n; v++) {
      const x = position[v * 3],
        y = position[v * 3 + 1],
        z = position[v * 3 + 2];
      let gx, gy, gz;
      if (def.band) {
        // narrow band: the gradient of the sampled grid (exact within the band), trilinear at the vertex; the curvature
        // from the grid's Laplacian at the nearest grid point (no extra field samples)
        const fx = (x - lo[0]) / cell, fy = (y - lo[1]) / cell, fz = (z - lo[2]) / cell; // prettier-ignore
        const g3 = gridGrad(f, nx, ny, nz, fx, fy, fz);
        gx = g3[0];
        gy = g3[1];
        gz = g3[2];
        curv[v] = gridLap(f, nx, ny, nz, Math.round(fx), Math.round(fy), Math.round(fz)) / (2 * cell * cell);
      } else {
        const fx1 = field(parts, x + e, y, z, null, def.warp), fx0 = field(parts, x - e, y, z, null, def.warp),
          fy1 = field(parts, x, y + e, z, null, def.warp), fy0 = field(parts, x, y - e, z, null, def.warp),
          fz1 = field(parts, x, y, z + e, null, def.warp), fz0 = field(parts, x, y, z - e, null, def.warp);
        gx = fx1 - fx0;
        gy = fy1 - fy0;
        gz = fz1 - fz0;
        // mean curvature from the same six samples (the field's Laplacian; the vertex sits on the zero level): the skin
        // model scatters light further where the surface curves tightly (a nose, an ear, a finger)
        curv[v] = (fx1 + fx0 + fy1 + fy0 + fz1 + fz0) / (2 * e * e);
      }
      const l = Math.hypot(gx, gy, gz) || 1;
      normal[v * 3] = gx / l;
      normal[v * 3 + 1] = gy / l;
      normal[v * 3 + 2] = gz / l;
      field(parts, x, y, z, col, null);
      if (def.tint) def.tint(x, y, z, col);
      color[v * 3] = col[0];
      color[v * 3 + 1] = col[1];
      color[v * 3 + 2] = col[2];
    }
    return { position, normal, color, curv, index: n > 65535 ? new Uint32Array(idx) : new Uint16Array(idx) };
  }
  /**
   * `band: true` (the cast's fine heads): the field is sampled on a grid 4× coarser first, and only the blocks the surface
   * can be in (a corner nearer than the block's diagonal, plus two cells for the normals) are sampled finely; the rest
   * keep the coarse value. The same mesh inside the band at a fraction of the cost. Deterministic.
   */
  function narrowBand(parts, def, f, nx, ny, nz, lo, cell) {
    const B = 4,
      cx = Math.ceil((nx - 1) / B) + 1,
      cy = Math.ceil((ny - 1) / B) + 1,
      cz = Math.ceil((nz - 1) / B) + 1,
      c = new Float32Array(cx * cy * cz),
      cat = (i, j, k) => (k * cy + j) * cx + i,
      thr = 1.25 * (B * cell * Math.sqrt(3) + 2 * cell),
      done = new Uint8Array(nx * ny * nz),
      at = (i, j, k) => (k * ny + j) * nx + i;
    for (let k = 0; k < cz; k++) for (let j = 0; j < cy; j++) for (let i = 0; i < cx; i++) c[cat(i, j, k)] = field(parts, lo[0] + i * B * cell, lo[1] + j * B * cell, lo[2] + k * B * cell, null, def.warp, true);
    for (let bk = 0; bk < cz - 1; bk++)
      for (let bj = 0; bj < cy - 1; bj++)
        for (let bi = 0; bi < cx - 1; bi++) {
          let near = false,
            mean = 0;
          for (let n = 0; n < 8; n++) {
            const v = c[cat(bi + (n & 1), bj + ((n >> 1) & 1), bk + ((n >> 2) & 1))];
            mean += v / 8;
            if (Math.abs(v) < thr) near = true;
          }
          for (let k = bk * B; k <= Math.min(nz - 1, bk * B + B); k++)
            for (let j = bj * B; j <= Math.min(ny - 1, bj * B + B); j++)
              for (let i = bi * B; i <= Math.min(nx - 1, bi * B + B); i++) {
                const a = at(i, j, k);
                if (done[a] === 2) continue;
                if (near) {
                  f[a] = field(parts, lo[0] + i * cell, lo[1] + j * cell, lo[2] + k * cell, null, def.warp, true);
                  done[a] = 2;
                } else if (!done[a]) {
                  f[a] = mean;
                  done[a] = 1;
                }
              }
        }
  }
  /** The Laplacian of a sampled grid at a grid point (in cell units; the point's own value left out, as on the zero level). */
  function gridLap(f, nx, ny, nz, i, j, k) {
    const v = (a, b, c) => f[(clamp(c, 0, nz - 1) * ny + clamp(b, 0, ny - 1)) * nx + clamp(a, 0, nx - 1)];
    return v(i + 1, j, k) + v(i - 1, j, k) + v(i, j + 1, k) + v(i, j - 1, k) + v(i, j, k + 1) + v(i, j, k - 1) - 6 * v(i, j, k);
  }
  /** The gradient of a sampled grid at a fractional grid point (central differences, trilinear). */
  function gridGrad(f, nx, ny, nz, fx, fy, fz) {
    const v = (i, j, k) => f[(clamp(k, 0, nz - 1) * ny + clamp(j, 0, ny - 1)) * nx + clamp(i, 0, nx - 1)],
      i0 = Math.floor(fx), j0 = Math.floor(fy), k0 = Math.floor(fz), u = fx - i0, w = fy - j0, q = fz - k0, // prettier-ignore
      out = [0, 0, 0];
    for (let n = 0; n < 8; n++) {
      const i = i0 + (n & 1),
        j = j0 + ((n >> 1) & 1),
        k = k0 + ((n >> 2) & 1),
        wt = (n & 1 ? u : 1 - u) * ((n >> 1) & 1 ? w : 1 - w) * ((n >> 2) & 1 ? q : 1 - q);
      out[0] += (v(i + 1, j, k) - v(i - 1, j, k)) * wt;
      out[1] += (v(i, j + 1, k) - v(i, j - 1, k)) * wt;
      out[2] += (v(i, j, k + 1) - v(i, j, k - 1)) * wt;
    }
    return out;
  }
  const cache = new Map();
  /** A THREE mesh of a sculpture (the geometry is built once per `key`). */
  function sculpture(T3, key, def, material) {
    let g = cache.get(key);
    if (!g) {
      const s = sculpt(def);
      g = new T3.BufferGeometry();
      g.setAttribute('position', new T3.BufferAttribute(s.position, 3));
      g.setAttribute('normal', new T3.BufferAttribute(s.normal, 3));
      g.setAttribute('color', new T3.BufferAttribute(s.color, 3));
      g.setAttribute('curv', new T3.BufferAttribute(s.curv, 1));
      g.setIndex(new T3.BufferAttribute(s.index, 1));
      g.computeBoundingSphere();
      cache.set(key, g);
    }
    const m = new T3.Mesh(g, material);
    m.castShadow = m.receiveShadow = true;
    return m;
  }
  /** The same sculpture meshed at a coarser grid: the shape fur shells are grown from (see fur() in realistic.js). */
  const coarse = (T3, key, def, res) => sculpture(T3, key + ':coarse' + res, Object.assign({}, def, { res }), null).geometry;
  Object.assign(REAL, { sculpt, sculpture, coarse, field: (parts, x, y, z) => field(prep(parts), x, y, z) });

  // ── shared pieces ────────────────────────────────────────────────────────
  /** A glossy dark bead eye (animals). */
  const bead = (T3, mat, at, r) => {
    const m = new T3.Mesh(new T3.SphereGeometry(r, 24, 16), mat('plastic', { color: '#07080a', roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.03 }));
    m.position.fromArray(at);
    m.castShadow = false;
    return m;
  };
  /** The painted front of an eye (iris fibres, limbal ring, pupil) as a canvas texture. Deterministic. */
  function irisTexture(T3, colour, seed) {
    const key = 'iris:' + colour + seed;
    if (cache.has(key)) return cache.get(key);
    const S = 512,
      cv = R.makeCanvas(S, S, true),
      c = cv.getContext('2d'),
      r = R.rng(seed),
      mid = S / 2,
      rad = S * 0.47;
    c.fillStyle = R.shade(colour, -0.55);
    c.fillRect(0, 0, S, S);
    const g = c.createRadialGradient(mid, mid, rad * 0.25, mid, mid, rad);
    g.addColorStop(0, R.shade(colour, 0.35));
    g.addColorStop(0.55, colour);
    g.addColorStop(0.92, R.shade(colour, -0.5));
    g.addColorStop(1, R.shade(colour, -0.8));
    c.fillStyle = g;
    c.beginPath();
    c.arc(mid, mid, rad, 0, Math.PI * 2);
    c.fill();
    for (let i = 0; i < 520; i++) {
      // fibres: thin radial strokes, lighter and darker than the base
      const a = r() * Math.PI * 2,
        r0 = rad * (0.26 + r() * 0.2),
        r1 = rad * (0.6 + r() * 0.38),
        wob = (r() - 0.5) * 0.09;
      c.strokeStyle = r() < 0.5 ? R.rgba(R.shade(colour, 0.6), 0.1 + r() * 0.25) : R.rgba(R.shade(colour, -0.6), 0.1 + r() * 0.3);
      c.lineWidth = 0.6 + r() * 2.2;
      c.beginPath();
      c.moveTo(mid + Math.cos(a) * r0, mid + Math.sin(a) * r0);
      c.lineTo(mid + Math.cos(a + wob) * r1, mid + Math.sin(a + wob) * r1);
      c.stroke();
    }
    const ring = c.createRadialGradient(mid, mid, rad * 0.24, mid, mid, rad * 0.42); // the collarette around the pupil
    ring.addColorStop(0, R.rgba('#e9b44c', 0.55));
    ring.addColorStop(1, R.rgba('#e9b44c', 0));
    c.fillStyle = ring;
    c.beginPath();
    c.arc(mid, mid, rad * 0.42, 0, Math.PI * 2);
    c.fill();
    const t = new T3.CanvasTexture(cv);
    t.colorSpace = T3.SRGBColorSpace;
    cache.set(key, t);
    return t;
  }
  /**
   * The catchlight's picture: the light source as the cornea mirrors it — white inside a soft edge (the mirror is a
   * curved, wet surface: the edge never cuts). 'box' a softbox (rounded corners), 'window' four panes behind mullions,
   * 'disc' the sun or a bulb. Cached per shape.
   */
  function catchTexture(T3, shape) {
    const key = 'catch:' + shape;
    if (cache.has(key)) return cache.get(key);
    const n = 64,
      cv = R.makeCanvas(n, n, true),
      c = cv.getContext('2d'),
      img = c.createImageData(n, n),
      sm = (a, b, x) => { const u = Math.min(1, Math.max(0, (x - a) / (b - a))); return u * u * (3 - 2 * u); }; // prettier-ignore
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const u = ((x + 0.5) / n) * 2 - 1,
          v = ((y + 0.5) / n) * 2 - 1;
        let a;
        if (shape === 'disc') a = 1 - sm(0.7, 1, Math.hypot(u, v));
        else {
          const r = 0.22, // corner radius
            qx = Math.max(Math.abs(u) - (0.86 - r), 0),
            qy = Math.max(Math.abs(v) - (0.86 - r), 0),
            d = Math.hypot(qx, qy) - r + Math.min(Math.max(Math.abs(u) - 0.86, Math.abs(v) - 0.86), 0); // signed distance to the rounded box
          a = 1 - sm(-0.1, 0.1, d);
          if (shape === 'window') a *= Math.min(sm(0.04, 0.11, Math.abs(u)), sm(0.04, 0.11, Math.abs(v))); // the mullions' cross
          a *= 0.88 + 0.12 * sm(1, -0.6, v); // a softbox is brighter at its top, where it faces the subject most squarely
        }
        const i = (y * n + x) * 4;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
        img.data[i + 3] = Math.round(255 * Math.max(0, Math.min(1, a)));
      }
    c.putImageData(img, 0, 0);
    const t = new T3.CanvasTexture(cv);
    t.colorSpace = T3.SRGBColorSpace;
    cache.set(key, t);
    return t;
  }
  /** An eyeball: sclera, textured iris set back under a clear cornea, a pupil that can open and close. */
  function eyeball(T3, mat, radius, colour, seed, o = {}) {
    const g = new T3.Group(),
      ir = radius * (o.iris || 0.5), // iris radius
      z = Math.sqrt(radius * radius - ir * ir);
    const open = Math.asin(ir / radius) * 0.97, // the sclera is a ball with a round window at the front
      ball = new T3.SphereGeometry(radius, 72, 48, 0, Math.PI * 2, open, Math.PI - open);
    ball.rotateX(Math.PI / 2);
    // the sclera: veined toward the corners (styles/_skin.js) — not on a dark animal eye, where there is none to see
    const sc = o.sclera || '#e9e2dc',
      light = parseInt(sc.slice(1, 3), 16) > 120,
      sTex = light && REAL.eyes ? REAL.eyes.sclera(T3, sc, seed, o.veins == null ? 1 : o.veins) : null;
    const sclera = new T3.Mesh(ball, mat('wet', Object.assign({ color: sTex ? '#ffffff' : sc, roughness: 0.2, vary: 0.12, scale: 4 / radius, bump: radius * 0.002, sss: 0.35, sssCol: '#ff8a70' }, sTex ? { map: sTex } : null)));
    const tex = irisTexture(T3, colour, seed),
      // an iris gathers light through the cornea from all sides: it never goes black, so it carries a little light of its own;
      // seen through the cornea it slides against the limbus with the view, and the cornea focuses a caustic on it
      irisMat = REAL.eyes ? REAL.eyes.iris(T3, tex, { lit: o.lit, depth: o.depth }) : new T3.MeshStandardMaterial({ map: tex, roughness: 0.55, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: o.lit == null ? 0.12 : o.lit }),
      iris = new T3.Mesh(new T3.CircleGeometry(ir, 64), irisMat);
    iris.position.z = z - radius * 0.05;
    const pupil = new T3.Mesh(new T3.CircleGeometry(ir * (o.pupil || 0.36), 48), new T3.MeshBasicMaterial({ color: 0x010101 }));
    pupil.position.z = z - radius * 0.045;
    const limbus = new T3.Mesh(new T3.RingGeometry(ir * 0.93, ir * 1.07, 64), new T3.MeshBasicMaterial({ color: 0x1a120e, transparent: true, opacity: 0.55, depthWrite: false }));
    limbus.position.z = z + radius * 0.002;
    // the cornea: a clear dome over the iris — it is what catches the light
    const cornea = new T3.Mesh(new T3.SphereGeometry(ir * 1.22, 48, 24, 0, Math.PI * 2, 0, 0.98), mat('cornea'));
    cornea.rotation.x = Math.PI / 2;
    cornea.position.z = z - ir * 0.62;
    // Catchlights: the bright reflection of the light source that makes an eye look alive. A real one needs the
    // light's own shape mirrored in the cornea; here two small bright discs are kept where that reflection would
    // sit — between the camera and the key light — by `look(cam, key)`, called every frame.
    const glint = (size, bright) => {
      const m = new T3.Mesh(new T3.CircleGeometry(radius * size, 24), new T3.MeshBasicMaterial({ color: new T3.Color(bright, bright, bright * 0.97), transparent: true, depthWrite: false, fog: false }));
      m.renderOrder = 5;
      return m;
    };
    // A person's eye (`o.shaped`, styles/_cast.js) mirrors the light's own shape instead: the softbox as a soft-edged
    // upright rectangle, a window as its panes, the sun as a disc — sized like the source seen in a convex mirror the size
    // of a cornea (≈ 0.15 × 0.19 of the eye's radius for a large softbox). `look(cam, key, src)` takes the shape.
    const shaped = (shape, wd, ht, bright) => {
      const m = new T3.Mesh(new T3.PlaneGeometry(radius * wd * 2, radius * ht * 2), new T3.MeshBasicMaterial({ color: new T3.Color(bright, bright, bright * 0.97), map: catchTexture(T3, shape), transparent: true, depthWrite: false, fog: false }));
      m.renderOrder = 5;
      return m;
    };
    const g1 = o.shaped ? shaped('box', 0.1, 0.125, 1.6) : glint(o.glint || 0.085, 1.7),
      g2 = o.shaped ? shaped('box', 0.028, 0.036, 0.9) : glint((o.glint || 0.085) * 0.45, 1.1);
    if (o.shaped) {
      g1.userData.size = [0.1, 0.125];
      g1.userData.shape = 'box';
    }
    for (const m of [iris, pupil, limbus, cornea, g1, g2]) m.castShadow = false;
    sclera.castShadow = sclera.receiveShadow = true;
    g.add(sclera, iris, pupil, limbus, cornea, g1, g2);
    g.userData.pupil = pupil;
    g.userData.eyeR = radius; // read by Reel.real.probe() (the quality gate): never by the picture
    if (o.shaped) g.userData.catch = g1; // …and the catchlight's shape, for the probe
    const a = new T3.Vector3(),
      b = new T3.Vector3(),
      q = new T3.Quaternion(),
      zAxis = new T3.Vector3(0, 0, 1),
      rr = radius * 1.035 + ir * 0.16,
      rc = ir * 1.22, // the cornea's sphere (as built above)
      cc = new T3.Vector3(0, 0, z - ir * 0.62);
    // the light's shape (Reel.real's light rig): 'box' (a softbox), 'window' (panes), 'disc' (the sun, a bare bulb)
    const reshape = src => {
      const shape = (src && src.shape) || 'box',
        sz = (src && src.size) || [0.1, 0.125];
      if (g1.userData.shape === shape && g1.userData.size[0] === sz[0] && g1.userData.size[1] === sz[1]) return;
      g1.userData.shape = shape;
      g1.userData.size = sz;
      g1.material.map = catchTexture(T3, shape);
      g1.material.needsUpdate = true;
      g1.scale.set(sz[0] / 0.1, sz[1] / 0.125, 1);
    };
    g.userData.look = (cam, key, src) => {
      if (o.shaped) reshape(src);
      g.updateWorldMatrix(true, false);
      g.getWorldQuaternion(q).invert();
      g.getWorldPosition(a);
      a.subVectors(cam.position, a).normalize().applyQuaternion(q); // to the camera, in the eye's own space
      b.copy(key || zAxis).applyQuaternion(q);
      b.multiplyScalar(0.42).add(a).add(zAxis).normalize(); // …pulled toward the light and kept on the front of the eye
      if (irisMat.userData.view) {
        // the iris's parallax and caustic, and the pupil sliding with the iris it sits in
        irisMat.userData.view.copy(a);
        irisMat.userData.light.copy(key || zAxis).applyQuaternion(q);
        const k = (irisMat.userData.depth.value * 2 * ir) / Math.max(a.z, 0.3);
        pupil.position.x = a.x * k;
        pupil.position.y = a.y * k;
      }
      if (o.shaped) {
        // a mirror: the light shows where the cornea's normal halves the angle between the lens and the light — on the
        // cornea's own sphere (its centre `cc`, radius `rc`), not the eyeball's, so it sits on the iris and not under the lid
        const l = b.copy(key || zAxis).applyQuaternion(q),
          hv = l.add(a).normalize();
        // a key high above the lens would mirror under the upper lid: the reflection is held in the open iris (≈ 10–2 o'clock)
        // and a side key would mirror on the iris's rim, into the white: it is held inside the iris as well
        if (hv.y > 0.16) (hv.y = 0.16), hv.normalize();
        const off = Math.hypot(hv.x, hv.y);
        if (off > 0.28) (hv.x *= 0.28 / off), (hv.y *= 0.28 / off), (hv.z = Math.sqrt(1 - 0.28 * 0.28));
        g1.position.copy(hv).multiplyScalar(rc * 1.012).add(cc);
        g1.quaternion.setFromUnitVectors(zAxis, hv);
        // the fill, low on the other side: a dim, small second window
        b.set(-hv.x * 0.8, -Math.abs(hv.y) * 0.5 - 0.12, hv.z).normalize();
        g2.position.copy(b).multiplyScalar(rc * 1.012).add(cc);
        g2.quaternion.setFromUnitVectors(zAxis, b);
        return;
      }
      g1.position.copy(b).multiplyScalar(rr);
      g1.quaternion.setFromUnitVectors(zAxis, b);
      b.set(-b.x * 0.7, -b.y * 0.9 - 0.25, Math.abs(b.z) + 0.6).normalize(); // the small one opposite, low
      g2.position.copy(b).multiplyScalar(rr);
      g2.quaternion.setFromUnitVectors(zAxis, b);
    };
    return g;
  }
  REAL.eyeball = eyeball;
  REAL.irisTexture = irisTexture;

  // ── the subjects ─────────────────────────────────────────────────────────
  // prettier-ignore
  REAL.subject('eye', {
    about: 'a human eye up close: wet sclera, fibrous iris under a clear cornea; the pupil breathes. options: { color }',
    height: 1.3, floating: true, focus: [0, 0.75, 0.6],
    build({ T3, mat, o, rng }) {
      const root = new T3.Group(), eye = eyeball(T3, mat, 0.62, o.color || '#3f7fa6', Math.floor(rng() * 1e5) + 7);
      eye.position.y = 0.75;
      root.add(eye);
      return { root, update(t, env) {
        // small saccades and a slow pupil
        eye.rotation.y = (noise.n1(t * 0.35, 5) - 0.5) * 0.22 + (noise.n1(Math.floor(t * 1.3), 9) - 0.5) * 0.05;
        eye.rotation.x = (noise.n1(t * 0.3, 6) - 0.5) * 0.12;
        eye.userData.pupil.scale.setScalar(1 + Math.sin(t * 0.8) * 0.16 + (noise.n1(t * 0.5, 3) - 0.5) * 0.12);
        if (env) eye.userData.look(env.cam, env.key);
      } };
    },
  });
  // prettier-ignore
  REAL.subject('brain', {
    about: 'a human brain: two folded hemispheres, cerebellum and stem; it turns slowly',
    height: 1.3, floating: true, focus: [0, 0.72, 0.3], turn: 28,
    build({ T3, mat, noise }) {
      const folds = (x, y, z) => { // winding sulci: the zero lines of a warped noise
        const wx = noise.n3(x * 2.1, y * 2.1, z * 2.1, 3) * 0.9, wy = noise.n3(x * 2.1 + 9, y * 2.1, z * 2.1, 4) * 0.9,
          g = Math.abs(noise.n3(x * 4.6 + wx, y * 4.6 + wy, z * 4.6, 7) * 2 - 1), g2 = Math.abs(noise.n3(x * 8.5 + wy, y * 8.5, z * 8.5 + wx, 8) * 2 - 1);
        return Math.min(clamp(g / 0.2), 0.45 + 0.55 * clamp(g2 / 0.25));
      };
      const m = REAL.sculpture(T3, 'brain', {
        res: 104, min: [-0.6, -0.02, -0.68], max: [0.6, 1.22, 0.68],
        parts: [
          { s: 'ell', at: [0.2, 0.74, 0.02], r: [0.3, 0.36, 0.55], color: '#d9b0a4', mirror: true, k: 0.015 },
          { s: 'ell', at: [0.2, 0.62, 0.3], r: [0.25, 0.24, 0.3], color: '#d9b0a4', mirror: true, k: 0.1 },      // frontal + temporal mass
          { s: 'ell', at: [0.27, 0.5, 0.05], r: [0.17, 0.14, 0.3], color: '#d9b0a4', mirror: true, k: 0.06 },    // temporal lobe
          { s: 'ell', at: [0, 0.38, -0.33], r: [0.33, 0.15, 0.2], color: '#cf9f96', k: 0.03 },                   // cerebellum
          { s: 'cap', at: [0, 0.42, -0.1], to: [0, 0.03, -0.05], r: [0.085, 0.06], color: '#d9b3a6', k: 0.05 },  // stem
        ],
        warp: (x, y, z, d) => (y > 0.47 || z > -0.1 ? (y < 0.3 ? 0 : 0.034 * (1 - folds(x, y, z))) : y > 0.2 && z < -0.12 ? 0.012 * (0.5 + 0.5 * Math.sin(y * 95)) : 0),
        tint: (x, y, z, c) => { if (y > 0.3) { const k = 0.55 + 0.45 * folds(x, y, z); c[0] *= k; c[1] *= k * k; c[2] *= k * k; } },
      }, mat('wet', { color: '#ffffff', vertexColors: true, roughness: 0.36, scale: 22, bump: 0.002, vary: 0.1, sss: 0.4, sssCol: '#ff6a4a' }));
      const root = new T3.Group();
      root.add(m);
      return { root, update(t) { root.rotation.y = Math.sin(t * 0.22) * 0.5; } };
    },
  });
  // prettier-ignore
  REAL.subject('hand', {
    about: 'an open human hand, palm to the camera. options: { tone (Fitzpatrick 1–6 or a colour), age, oil, color }',
    height: 1.42, focus: [0, 0.8, 0.1], floating: true,
    build({ T3, mat, o }) {
      const skin = o.color || (o.tone != null ? REAL.skin.tone(o.tone) : '#d6a07f'), parts = [
        { s: 'ell', at: [0, 0.6, 0], r: [0.25, 0.25, 0.08], color: skin },                                   // palm
        { s: 'ell', at: [-0.13, 0.5, 0.045], r: [0.11, 0.17, 0.07], color: skin, k: 0.05 },                   // thenar (thumb pad)
        { s: 'ell', at: [0.15, 0.5, 0.035], r: [0.08, 0.16, 0.06], color: skin, k: 0.05 },                    // hypothenar
        { s: 'ell', at: [0, 0.16, -0.01], r: [0.15, 0.3, 0.085], color: skin, k: 0.1 },                        // wrist
        { s: 'ell', at: [0, 0.63, 0.07], r: [0.13, 0.13, 0.04], color: '#c98a6f', paint: 0.5, blend: 0.08 },  // the hollow of the palm, a little redder
      ];
      // four fingers: [x at the knuckle, length, radius, lean]
      [[-0.175, 0.47, 0.046, -0.1], [-0.06, 0.53, 0.048, -0.03], [0.055, 0.5, 0.045, 0.04], [0.162, 0.39, 0.039, 0.13]].forEach(([x, len, r, lean], n) => {
        const y0 = 0.82 - Math.abs(x - -0.03) * 0.28, seg = [0.44, 0.31, 0.25];
        let px = x, py = y0, pz = 0.005, a = lean;
        seg.forEach((sf, s) => {
          const l = len * sf, qx = px + Math.sin(a) * l, qy = py + Math.cos(a) * l, qz = pz + 0.018 * (s + 1) * (s + 1) * 0.5;
          parts.push({ s: 'cap', at: [px, py, pz], to: [qx, qy, qz], r: [r * (1 - s * 0.09), r * (0.93 - s * 0.09)], color: skin, limb: n, k: 0.045 });
          parts.push({ s: 'sph', at: [qx, qy, qz - 0.004], r: r * (0.98 - s * 0.1), color: s < 2 ? '#cf9173' : skin, limb: n, k: 0.045 });   // knuckle
          px = qx; py = qy; pz = qz; a += lean * 0.25;
        });
        parts.push({ s: 'ell', at: [px, py - 0.03, pz + 0.03], r: [r * 0.7, r * 0.9, 0.02], color: '#dba58b', paint: 0.6, blend: 0.03 });      // finger pad
      });
      // thumb
      parts.push({ s: 'cap', at: [-0.2, 0.47, 0.05], to: [-0.34, 0.62, 0.1], r: [0.068, 0.058], color: skin, limb: 4, k: 0.07 });
      parts.push({ s: 'cap', at: [-0.34, 0.62, 0.1], to: [-0.41, 0.79, 0.12], r: [0.055, 0.045], color: skin, limb: 4, k: 0.07 });
      parts.push({ s: 'sph', at: [-0.34, 0.62, 0.1], r: 0.06, color: '#cf9173', limb: 4, k: 0.07 });
      // the skin model (styles/_skin.js): scattered light, an oily and a sheen lobe, pores and creases
      const m = REAL.sculpture(T3, 'hand' + skin, { res: 112, min: [-0.52, -0.02, -0.2], max: [0.36, 1.46, 0.3], parts }, mat('skin', Object.assign(REAL.skin.params({ tone: skin, age: o.age, oil: o.oil == null ? 0.25 : o.oil, vertexColors: true }), { vertexColors: true })));
      const root = new T3.Group();
      root.add(m);
      return { root, update(t) { root.rotation.y = Math.sin(t * 0.3) * 0.22; root.rotation.x = Math.sin(t * 0.23 + 1) * 0.05; } };
    },
  });
  // prettier-ignore
  REAL.subject('face', {
    about: "a human head and shoulders, sculpted like a portrait bust, with living eyes. options: { tone (Fitzpatrick 1–6 or a colour), age, oil, freckles, eyes, groom: { style: 'short' | 'crop' | 'bob' | 'long' | 'curly' | 'bun' | 'braid' | 'bald', color, melanin, … }, beard: 'stubble', wear: 'knit' | 'cloth' | 'leather' | 'none', color, hair }",
    height: 1.5, focus: [0, 1.06, 0.3],
    build({ T3, mat, o, rng, hair: groom }) {
      const H = REAL.hair, SK = REAL.skin,
        skin = o.color || SK.tone(o.tone == null ? '#c69a7d' : o.tone),
        gs = H.spec(Object.assign({ style: 'short', color: o.hair || '#2a1e17', seed: 11 }, typeof o.groom === 'string' ? { style: o.groom } : o.groom || {})),
        bald = gs.style === 'bald', hairCol = gs.color, lip = '#a9685c';
      const parts = [
        { s: 'ell', at: [0, 1.14, -0.03], r: [0.275, 0.31, 0.32], color: skin },                                   // skull
        { s: 'ell', at: [0, 0.97, 0.06], r: [0.235, 0.27, 0.25], color: skin, k: 0.1 },                            // face mass
        { s: 'ell', at: [0, 0.79, 0.1], r: [0.19, 0.13, 0.18], color: skin, k: 0.09 },                             // jaw
        { s: 'sph', at: [0, 0.725, 0.21], r: 0.07, color: skin, k: 0.07 },                                         // chin
        { s: 'ell', at: [0.15, 0.97, 0.17], r: [0.09, 0.08, 0.09], color: skin, k: 0.09, mirror: true },           // cheekbones
        { s: 'ell', at: [0.1, 1.125, 0.25], r: [0.1, 0.03, 0.055], color: skin, k: 0.05, mirror: true, rot: [0, 0, -0.1] }, // brow
        { s: 'cap', at: [0, 1.09, 0.285], to: [0, 0.955, 0.385], r: [0.032, 0.044], color: skin, k: 0.05 },        // nose bridge → tip
        { s: 'sph', at: [0, 0.94, 0.375], r: 0.048, color: skin, k: 0.03 },
        { s: 'sph', at: [0.046, 0.93, 0.33], r: 0.034, color: skin, k: 0.03, mirror: true },                       // nostril wings
        { s: 'ell', at: [0.105, 1.058, 0.3], r: [0.052, 0.03, 0.05], cut: true, k: 0.03, mirror: true },           // eye sockets
        { s: 'ell', at: [0, 0.838, 0.3], r: [0.082, 0.02, 0.04], color: lip, k: 0.025, blend: 0.012 },             // upper lip
        { s: 'ell', at: [0, 0.803, 0.297], r: [0.072, 0.026, 0.04], color: lip, k: 0.025, blend: 0.012 },          // lower lip
        { s: 'box', at: [0, 0.822, 0.35], r: [0.07, 0.003, 0.03], round: 0.002, cut: true, k: 0.012 },             // the line between them
        { s: 'ell', at: [0.285, 1.03, -0.02], r: [0.03, 0.08, 0.05], color: skin, k: 0.03, mirror: true, rot: [0, -0.35, 0] }, // ears
        { s: 'cap', at: [0, 0.76, -0.04], to: [0, 0.36, -0.06], r: [0.125, 0.15], color: skin, k: 0.09 },          // neck
        { s: 'ell', at: [0, 0.2, -0.05], r: [0.58, 0.19, 0.24], color: skin, k: 0.16 },                            // shoulders
        { s: 'box', at: [0, -0.26, 0], r: [1, 0.25, 1], round: 0, cut: true, k: 0.02 },                            // cut flat at the base
        // blood under thin skin: cheeks, the nose and the ears redder (styles/_skin.js)
        ...SK.regions(skin, { cheeks: [0.15, 0.93, 0.24], nose: [0, 0.95, 0.37], ears: [0.29, 1.03, -0.02] }),
        { s: 'ell', at: [0, 1.2, -0.07], r: [0.292, 0.3, 0.335], k: 0.03 },                                        // the scalp under the hair
        ...(bald ? [] : [{ s: 'ell', at: [0, 1.21, -0.08], r: [0.3, 0.3, 0.345], color: hairCol, paint: 0.85, blend: 0.012 }]),
      ];
      const skinMat = mat('skin', Object.assign(SK.params({ tone: skin, age: o.age, oil: o.oil, freckles: o.freckles, vertexColors: true,
        freckleAt: [[0.13, 0.97, 0.25, 0.11], [-0.13, 0.97, 0.25, 0.11], [0, 0.99, 0.36, 0.07], [0, 0, 0, 0]] }), { vertexColors: true }));
      const m = REAL.sculpture(T3, 'face' + skin + hairCol + bald, { res: 120, min: [-0.62, -0.02, -0.42], max: [0.62, 1.5, 0.46], parts }, skinMat);
      const root = new T3.Group(), eyes = [], seed = Math.floor(rng() * 1e5), lidMat = mat('skin', SK.params({ tone: skin, age: o.age, oil: o.oil }));
      const browCol = o.brows || (bald ? '#3a2c22' : hairCol), lashCol = o.brows || H.melanin(Math.max(0.85, gs.melanin == null ? 0.85 : gs.melanin));
      for (const sx of [1, -1]) {
        const e = eyeball(T3, mat, 0.043, o.eyes || '#5a4632', seed, { glint: 0.07, shaped: true });
        e.position.set(0.105 * sx, 1.056, 0.252);
        eyes.push(e);
        // lids: two soft shells over the top and bottom of the eyeball
        const lid = (a0, a1) => { const l = new T3.Mesh(new T3.SphereGeometry(0.0475, 32, 16, 0, Math.PI * 2, a0, a1), lidMat); l.rotation.x = -0.1; l.position.copy(e.position); l.castShadow = false; root.add(l); return l; };
        const upper = (e.userData.lid = lid(0, 1.42)), lower = lid(1.98, 1.2);
        // lashes: a small groom on each lid's edge — the upper one moves with the blink
        const edge = (th, n, down) => Array.from({ length: n }, (_, i) => {
          const ph = (i / (n - 1) - 0.5) * 2.3, R0 = 0.0476 * Math.sin(th), y = 0.0476 * Math.cos(th), out = [Math.sin(ph), down, Math.cos(ph)];
          return { p: [R0 * Math.sin(ph), y, R0 * Math.cos(ph)], n: out, dir: out };
        });
        upper.add(groom(null, { style: 'lash', roots: edge(1.42, 46, -0.25), length: 0.021, color: lashCol, swing: 0, seed: 3 + sx }));
        lower.add(groom(null, { style: 'lash', roots: edge(1.98, 26, -0.6), length: 0.011, upcurl: -0.4, color: lashCol, swing: 0, seed: 5 + sx }));
        // the tear line along the lower lid and the caruncle in the inner corner: the wet edges that make an eye look alive
        const tearGeo = new T3.TorusGeometry(0.0476 * Math.sin(1.98) * 0.985, 0.0017, 6, 40, Math.PI);
        tearGeo.rotateX(Math.PI / 2);
        const tear = new T3.Mesh(tearGeo, mat('wet', { color: '#f0c4b4', roughness: 0.04, clearcoat: 1, clearcoatRoughness: 0.02, vary: 0, bump: 0, sss: 0 }));
        tear.position.y = 0.0476 * Math.cos(1.98) + 0.0008;
        tear.castShadow = false; tear.userData.cast = false;
        lower.add(tear);
        const car = new T3.Mesh(new T3.SphereGeometry(0.0085, 16, 10), mat('wet', { color: '#d98c86', roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05, sss: 0.4, sssCol: '#ff5040' }));
        car.scale.set(0.8, 1.1, 0.7);
        car.position.set(e.position.x - sx * 0.036, e.position.y - 0.004, e.position.z + 0.019);
        car.castShadow = false; car.userData.cast = false;
        root.add(car);
      }
      const add = [m, ...eyes];
      // hair: strands grown from the painted scalp, resting on the skull, the face and the shoulders
      const scalp = (x, y, z) => { const dx = x / 0.3, dy = (y - 1.21) / 0.3, dz = (z + 0.08) / 0.345, d = Math.sqrt(dx * dx + dy * dy + dz * dz); return clamp((1.04 - d) / 0.06) * clamp((y - 0.98) / 0.1 + (z < 0.1 ? 0.6 : 0)); };
      const collide = [{ at: [0, 1.2, -0.07], r: [0.3, 0.31, 0.345] }, { at: [0, 0.97, 0.06], r: [0.25, 0.28, 0.26] }, { at: [0, 0.98, 0.14], r: [0.21, 0.24, 0.28] }, { at: [0, 0.79, 0.08], r: [0.2, 0.14, 0.19] }, { at: [0, 0.2, -0.05], r: [0.6, 0.21, 0.26] }, { at: [0, 0.55, -0.05], r: [0.15, 0.3, 0.16] }];
      add.push(groom(m, Object.assign({}, gs, { region: bald ? (x, y, z) => scalp(x, y, z) * clamp((1.16 - y) / 0.05) : scalp, collide, center: [0, 1.14, -0.03],
        bunAt: gs.bunAt || (gs.style === 'braid' ? [0, 1.02, -0.36] : [0, 1.36, -0.25]) })));
      // brows: short hairs combed out along the brow ridge
      add.push(groom(m, { style: 'brow', color: browCol, seed: 21, swing: 0, comb: p => [Math.sign(p[0]), 0.3, 0], lift: 0.08, children: 6, region: (x, y, z) => { const dx = (Math.abs(x) - 0.105) / 0.07, dy = (y - 1.128 + (Math.abs(x) - 0.105) * 0.1) / 0.016; return z > 0.2 && dx * dx + dy * dy < 1 ? 1 : 0; } }));
      if (o.beard) add.push(groom(m, { style: 'stubble', color: browCol, seed: 23, swing: 0, region: (x, y, z) => (z > 0.02 && y < 0.95 && y > 0.66 && !(y > 0.78 && y < 0.86 && Math.abs(x) < 0.09 && z > 0.25) ? clamp((0.95 - y) / 0.05) : 0) }));
      // clothes: a knit (or woven, or leather) top over the shoulders, up to a crew neck
      const wear = o.wear == null ? 'knit' : o.wear;
      if (wear && wear !== 'none') {
        const top = REAL.sculpture(T3, 'face-wear', { res: 104, min: [-0.66, -0.02, -0.34], max: [0.66, 0.62, 0.26], parts: [
          { s: 'ell', at: [0, 0.2, -0.05], r: [0.6, 0.212, 0.262], k: 0.16 },
          { s: 'cap', at: [0, 0.6, -0.05], to: [0, 0.34, -0.06], r: [0.148, 0.17], k: 0.1 },                      // the collar…
          { s: 'box', at: [0, 0.8, 0], r: [1, 0.25, 1], round: 0, cut: true, k: 0.008 },                          // …cut flat round the neck
          { s: 'box', at: [0, -0.26, 0], r: [1, 0.25, 1], round: 0, cut: true, k: 0.02 },
        ] }, mat({ knit: 1, cloth: 1, leather: 1 }[wear] ? wear : 'knit', o.wearColor ? { color: o.wearColor } : undefined));
        add.push(top);
      }
      root.add(...add);
      let drive = null;
      return { root, update(t, env) {
        const gx = (noise.n1(t * 0.3, 21) - 0.5) * 0.35, gy = (noise.n1(t * 0.27, 22) - 0.5) * 0.14, cyc = (t + 1.3) % 3.7, blink = cyc < 0.16 ? Math.sin((cyc / 0.16) * PI) : 0;
        root.rotation.y = Math.sin(t * 0.25) * 0.1;
        for (const e of eyes) e.userData.lid.rotation.x = -0.1 + blink * 0.75;
        // the eyes: a person's gaze, saccades and pupils (styles/_cast.js eyeDriver: the lens unless options.gaze says otherwise)
        if (env && env.cam && REAL.cast && REAL.cast.eyeDriver) { root.updateWorldMatrix(true, true); (drive || (drive = REAL.cast.eyeDriver(o, seed, env.S)))(eyes, t, env); }
        else for (const e of eyes) { e.rotation.set(gy, gx, 0); if (env) e.userData.look(env.cam, env.key); }
      } };
    },
  });
  // prettier-ignore
  REAL.subject('penguin', {
    about: 'an emperor penguin standing: black back, white front, gold at the neck; it shifts its weight and blinks',
    height: 1.25, focus: [0, 1.02, 0.12], turn: 24,
    build({ T3, mat }) {
      const black = '#0c0d11', white = '#f1eee6', parts = [
        { s: 'ell', at: [0, 0.5, 0], r: [0.265, 0.5, 0.25], color: black },                                 // body
        { s: 'ell', at: [0, 0.4, 0.04], r: [0.255, 0.36, 0.26], color: black, k: 0.1 },                     // belly
        { s: 'ell', at: [0, 0.86, 0.0], r: [0.19, 0.2, 0.18], color: black, k: 0.12 },                      // shoulders / neck
        { s: 'ell', at: [0, 1.06, 0.03], r: [0.15, 0.16, 0.17], color: black, k: 0.09 },                    // head
        { s: 'cap', at: [0, 1.05, 0.15], to: [0, 1.01, 0.37], r: [0.052, 0.012], color: '#1b1a1c', k: 0.035 }, // beak
        { s: 'ell', at: [0.285, 0.62, -0.01], r: [0.04, 0.3, 0.115], color: black, k: 0.035, mirror: true, rot: [0.05, 0, 0.16] }, // flippers
        { s: 'ell', at: [0.12, 0.035, 0.11], r: [0.09, 0.04, 0.15], color: '#2a2a2e', k: 0.03, mirror: true, rot: [0, 0.25, 0] },    // feet
        { s: 'cap', at: [0, 0.14, -0.2], to: [0, 0.02, -0.36], r: [0.09, 0.03], color: black, k: 0.06 },    // tail
        // plumage, painted on
        { s: 'ell', at: [0, 0.46, 0.2], r: [0.21, 0.47, 0.2], color: white, paint: true, blend: 0.035 },
        { s: 'ell', at: [0, 0.83, 0.16], r: [0.15, 0.085, 0.1], color: '#f3cf6a', paint: 0.85, blend: 0.022 },  // the yellow bib under the throat…
        { s: 'ell', at: [0, 0.74, 0.2], r: [0.13, 0.09, 0.08], color: '#f6e6b4', paint: 0.5, blend: 0.03 },      // …fading into the white
        { s: 'ell', at: [0.135, 0.99, 0.02], r: [0.05, 0.1, 0.09], color: '#f2a41c', paint: 0.95, blend: 0.035, mirror: true }, // ear patches
        { s: 'cap', at: [0, 1.018, 0.2], to: [0, 0.998, 0.33], r: [0.03, 0.008], color: '#e8734a', paint: 0.9, blend: 0.014 },  // the stripe on the lower bill
        { s: 'ell', at: [0.295, 0.6, 0.05], r: [0.03, 0.26, 0.09], color: '#d9d6cf', paint: 0.5, blend: 0.03, mirror: true },   // pale underside of the flipper
      ];
      const body = REAL.sculpture(T3, 'penguin', { res: 104, min: [-0.46, -0.02, -0.42], max: [0.46, 1.26, 0.42], parts }, mat('feather', { color: '#ffffff', vertexColors: true, vary: 0.08, bump: 0.002, scale: 90 }));
      const root = new T3.Group(), eyes = [1, -1].map(sx => bead(T3, mat, [0.098 * sx, 1.085, 0.125], 0.019));
      root.add(body, ...eyes);
      return { root, update(t) {
        root.rotation.z = Math.sin(t * 0.8) * 0.022;                       // weight from foot to foot
        root.rotation.y = Math.sin(t * 0.33 + 0.6) * 0.16;
        root.scale.set(1 + Math.sin(t * 1.5) * 0.006, 1 - Math.sin(t * 1.5) * 0.006, 1 + Math.sin(t * 1.5) * 0.008); // breathing
        const cyc = (t + 2.1) % 4.3; for (const e of eyes) e.scale.y = cyc < 0.14 ? 1 - Math.sin((cyc / 0.14) * PI) * 0.9 : 1;
      } };
    },
  });
  // prettier-ignore
  REAL.subject('bear', {
    about: 'a polar bear on all fours, heavy and soft-furred; it breathes and looks around',
    height: 1.0, focus: [0, 0.74, 0.9], turn: 38, wide: 1.9,
    build({ T3, mat, hair: groom }) {
      const fur = '#ece6d6', parts = [
        { s: 'ell', at: [0, 0.6, -0.05], r: [0.31, 0.3, 0.6], color: fur },                                  // barrel
        { s: 'ell', at: [0, 0.66, 0.38], r: [0.27, 0.27, 0.3], color: fur, k: 0.12 },                        // shoulders
        { s: 'ell', at: [0, 0.64, -0.5], r: [0.3, 0.3, 0.3], color: fur, k: 0.12 },                          // rump
        { s: 'cap', at: [0, 0.7, 0.55], to: [0, 0.74, 0.86], r: [0.2, 0.15], color: fur, k: 0.1 },           // neck
        { s: 'ell', at: [0, 0.75, 0.93], r: [0.155, 0.14, 0.17], color: fur, k: 0.07 },                      // head
        { s: 'cap', at: [0, 0.71, 1.03], to: [0, 0.68, 1.25], r: [0.095, 0.06], color: fur, k: 0.05 },       // muzzle
        { s: 'sph', at: [0, 0.69, 1.3], r: 0.035, color: '#141214', k: 0.012 },                              // nose
        { s: 'sph', at: [0.105, 0.87, 0.88], r: 0.042, color: '#d8cfbc', k: 0.02, mirror: true },            // ears
        { s: 'cap', at: [0.2, 0.52, 0.4], to: [0.2, 0.09, 0.44], r: [0.13, 0.1], color: fur, k: 0.09, mirror: true },   // front legs
        { s: 'cap', at: [0.21, 0.5, -0.5], to: [0.21, 0.09, -0.54], r: [0.14, 0.1], color: fur, k: 0.09, mirror: true }, // hind legs
        { s: 'ell', at: [0.2, 0.05, 0.5], r: [0.11, 0.055, 0.15], color: fur, k: 0.04, mirror: true },       // paws
        { s: 'ell', at: [0.21, 0.05, -0.49], r: [0.11, 0.055, 0.16], color: fur, k: 0.04, mirror: true },
        { s: 'sph', at: [0, 0.6, -0.82], r: 0.06, color: fur, k: 0.05 },                                     // tail
        { s: 'ell', at: [0, 0.3, 0], r: [0.25, 0.14, 0.6], color: '#cfc6b0', paint: 0.5, blend: 0.1 },       // shadowed belly fur
      ];
      const body = REAL.sculpture(T3, 'bear', { res: 112, min: [-0.5, -0.02, -0.95], max: [0.5, 1.0, 1.4], parts }, mat('fur', { color: '#ffffff', vertexColors: true, sheenColor: '#fffaf0', sssCol: '#ffe2b8', bump: 0.003, scale: 110, vary: 0.12 }));
      const root = new T3.Group(), eyes = [1, -1].map(sx => bead(T3, mat, [0.07 * sx, 0.79, 1.065], 0.016));
      // short on the muzzle and the paws, long on the body
      // a groomed coat (styles/_hair.js): long on the body, combed back and down, short on the muzzle and the paws
      const lenAt = (x, y, z) => clamp((1.22 - z) / 0.25) * clamp(y / 0.14) * (z > 0.85 ? 0.5 : 1) * (Math.hypot(Math.abs(x) - 0.07, y - 0.79, z - 1.06) < 0.035 ? 0 : 1);
      root.add(body, groom(body, { style: 'fur-long', color: 'surface', tip: '#fffdf4', length: 0.06, comb: [0, -0.7, -1], seed: 31, region: (x, y, z) => (lenAt(x, y, z) > 0.05 ? 1 : 0), lenAt }), ...eyes);
      return { root, update(t) {
        root.scale.set(1 + Math.sin(t * 1.1) * 0.008, 1 + Math.sin(t * 1.1) * 0.01, 1);
        root.rotation.y = Math.sin(t * 0.28) * 0.08;
      } };
    },
  });
  // prettier-ignore
  REAL.subject('fish', {
    about: 'a reef fish swimming in place: orange with white bands. options: { color }',
    height: 0.9, floating: true, focus: [0, 0.75, 0.25], turn: 62, wide: 1.6,
    build({ T3, mat, o }) {
      const c1 = o.color || '#f07a1a', parts = [
        { s: 'ell', at: [0, 0.75, 0], r: [0.13, 0.25, 0.46], color: c1 },
        { s: 'ell', at: [0, 0.75, 0.3], r: [0.115, 0.2, 0.2], color: c1, k: 0.08 },                               // head
        { s: 'cap', at: [0, 0.75, -0.38], to: [0, 0.75, -0.6], r: [0.07, 0.045], color: c1, k: 0.06 },            // tail stalk
        { s: 'ell', at: [0, 0.75, -0.72], r: [0.016, 0.22, 0.15], color: c1, k: 0.04 },                           // tail fin
        { s: 'ell', at: [0, 1.0, -0.06], r: [0.014, 0.13, 0.26], color: c1, k: 0.035 },                           // dorsal fin
        { s: 'ell', at: [0, 0.5, -0.12], r: [0.014, 0.1, 0.14], color: c1, k: 0.035 },                            // anal fin
        { s: 'ell', at: [0.13, 0.67, 0.14], r: [0.012, 0.09, 0.12], color: c1, k: 0.025, mirror: true, rot: [0.5, 0.5, 0.4] }, // pectoral fins
        { s: 'ell', at: [0, 0.75, 0.2], r: [0.3, 0.4, 0.045], color: '#f6f3ea', paint: true, blend: 0.012 },      // bands
        { s: 'ell', at: [0, 0.75, -0.12], r: [0.3, 0.4, 0.05], color: '#f6f3ea', paint: true, blend: 0.012 },
        { s: 'ell', at: [0, 0.75, -0.55], r: [0.3, 0.4, 0.03], color: '#f6f3ea', paint: true, blend: 0.012 },
        { s: 'ell', at: [0, 0.75, -0.82], r: [0.3, 0.4, 0.07], color: '#17120f', paint: 0.9, blend: 0.03 },       // dark fin edges
        { s: 'ell', at: [0, 1.13, -0.06], r: [0.3, 0.05, 0.4], color: '#17120f', paint: 0.9, blend: 0.03 },
      ];
      const body = REAL.sculpture(T3, 'fish' + c1, { res: 112, min: [-0.3, 0.32, -0.95], max: [0.3, 1.2, 0.55], parts }, mat('wet', { color: '#ffffff', vertexColors: true, roughness: 0.28, scale: 60, bump: 0.002, vary: 0.1, sss: 0.3, sssCol: '#ffb070' }));
      const root = new T3.Group(), eyes = [1, -1].map(sx => bead(T3, mat, [0.098 * sx, 0.8, 0.33], 0.034));
      root.add(body, ...eyes);
      return { root, update(t) {
        root.rotation.y = Math.sin(t * 2.6) * 0.09;                   // the body sways as it holds its place
        root.position.x = Math.sin(t * 0.7) * 0.05; root.position.y = Math.sin(t * 0.9 + 1) * 0.04;
        root.rotation.z = Math.sin(t * 1.3) * 0.03;
      } };
    },
  });
  // prettier-ignore
  REAL.subject('bird', {
    about: 'a small songbird (a robin): round body, red breast; it cocks its head',
    height: 0.62, focus: [0, 0.42, 0.14], turn: 40,
    build({ T3, mat, hair: groom }) {
      const brown = '#6b5a45', D = 0.1, parts0 = [
        { s: 'ell', at: [0, 0.34, 0], r: [0.17, 0.19, 0.23], color: brown, rot: [-0.35, 0, 0] },                 // body
        { s: 'sph', at: [0, 0.56, 0.12], r: 0.115, color: brown, k: 0.07 },                                      // head
        { s: 'cap', at: [0, 0.555, 0.22], to: [0, 0.54, 0.32], r: [0.026, 0.004], color: '#2b2520', k: 0.012 },   // bill
        { s: 'ell', at: [0, 0.27, -0.3], r: [0.06, 0.016, 0.17], color: '#4a3e30', k: 0.03, rot: [0.5, 0, 0] },  // tail
        { s: 'ell', at: [0.14, 0.37, -0.05], r: [0.035, 0.11, 0.19], color: '#55473a', k: 0.04, mirror: true, rot: [-0.45, 0, 0.05] }, // wings
        { s: 'cap', at: [0.05, 0.2, 0.02], to: [0.055, 0.02, 0.04], r: [0.011, 0.009], color: '#3a2e26', k: 0.01, mirror: true },    // legs
        { s: 'ell', at: [0.055, 0.012, 0.07], r: [0.035, 0.01, 0.06], color: '#3a2e26', k: 0.01, mirror: true },                    // feet
        { s: 'ell', at: [0, 0.4, 0.17], r: [0.125, 0.15, 0.1], color: '#e2622a', paint: true, blend: 0.03 },      // red breast
        { s: 'ell', at: [0, 0.53, 0.2], r: [0.085, 0.07, 0.06], color: '#e2622a', paint: true, blend: 0.03 },     // …up to the face
        { s: 'ell', at: [0, 0.2, 0.06], r: [0.12, 0.09, 0.14], color: '#e9e2d4', paint: 0.9, blend: 0.04 },       // pale belly
      ];
      // everything but the legs and feet sits D lower: a robin crouches over its feet
      const parts = parts0.map(p => (p.at[1] < 0.21 && p.s !== 'ell' ? p : p.at[1] < 0.02 ? p : Object.assign({}, p, { at: [p.at[0], p.at[1] - D, p.at[2]], to: p.to && [p.to[0], p.to[1] - D, p.to[2]] })));
      const body = REAL.sculpture(T3, 'bird', { res: 104, min: [-0.26, -0.01, -0.5], max: [0.26, 0.64, 0.36], parts }, mat('feather', { color: '#ffffff', vertexColors: true, sheenColor: '#e8d8c0', scale: 70, bump: 0.004 }));
      const root = new T3.Group(), eyes = [1, -1].map(sx => bead(T3, mat, [0.078 * sx, 0.485, 0.175], 0.017));
      const lenAt = (x, y, z) => clamp((y - 0.1) / 0.08) * clamp((0.2 - z) / 0.04 + (y < 0.42 ? 1 : 0)) * (Math.hypot(Math.abs(x) - 0.078, y - 0.485, z - 0.175) < 0.03 ? 0 : 1);
      root.add(body, groom(body, { style: 'fur-short', color: 'surface', tip: '#fff4e4', length: 0.022, comb: [0, -0.5, -1], gd: 4200, seed: 37, region: (x, y, z) => (lenAt(x, y, z) > 0.05 ? 1 : 0), lenAt }), ...eyes);
      return { root, update(t) {
        const s = Math.floor(t * 0.9), k = clamp((t * 0.9 - s) / 0.12);         // quick, held head-cocks — the whole bird, it is tiny
        root.rotation.y = lerp((noise.n1(s, 31) - 0.5) * 0.5, (noise.n1(s + 1, 31) - 0.5) * 0.5, k * k * (3 - 2 * k));
        root.rotation.z = lerp((noise.n1(s, 32) - 0.5) * 0.12, (noise.n1(s + 1, 32) - 0.5) * 0.12, k);
      } };
    },
  });

  // prettier-ignore
  REAL.subject('chick', {
    about: 'a penguin chick in thick down: dark cap, pale face, big amber eyes that catch the light, a white egg tooth on the bill; it blinks, shivers and looks around. options: { eyes, eggTooth: false | size }',
    height: 0.95, focus: [0, 0.68, 0.2], turn: 14,
    build({ T3, mat, o, rng, hair: groom }) {
      const down = '#d6d9e0', cap = '#161b2a', parts = [
        { s: 'ell', at: [0, 0.3, 0], r: [0.27, 0.29, 0.25], color: down },                                   // body
        { s: 'ell', at: [0, 0.22, 0.03], r: [0.25, 0.2, 0.24], color: '#e4e1da', k: 0.1 },                   // belly
        { s: 'ell', at: [0, 0.68, 0.01], r: [0.235, 0.215, 0.215], color: down, k: 0.11 },                   // head
        { s: 'ell', at: [0.11, 0.69, 0.165], r: [0.085, 0.085, 0.04], cut: true, k: 0.03, mirror: true },    // sockets for the big eyes
        { s: 'ell', at: [0.27, 0.34, 0.0], r: [0.035, 0.15, 0.085], color: '#8a90a0', k: 0.04, mirror: true, rot: [0.05, 0, 0.42] }, // wings
        { s: 'cap', at: [0.0, 0.88, -0.02], to: [0.02, 0.985, -0.06], r: [0.035, 0.012], color: cap, k: 0.04 }, // the tuft
        { s: 'cap', at: [-0.03, 0.87, -0.03], to: [-0.07, 0.95, -0.09], r: [0.03, 0.01], color: cap, k: 0.04 },
        // plumage, painted on
        { s: 'ell', at: [0, 0.8, -0.08], r: [0.26, 0.2, 0.26], color: cap, paint: true, blend: 0.03 },       // the dark cap and nape
        { s: 'ell', at: [0, 0.66, 0.16], r: [0.2, 0.15, 0.12], color: '#eeeae4', paint: 0.95, blend: 0.03 }, // the pale face
        { s: 'ell', at: [0, 0.5, -0.12], r: [0.3, 0.18, 0.2], color: '#3a4254', paint: 0.8, blend: 0.05 },   // grey collar at the back
        { s: 'ell', at: [0, 0.2, 0.14], r: [0.2, 0.2, 0.14], color: '#f0ede6', paint: 0.9, blend: 0.05 },    // pale belly
        { s: 'ell', at: [0.11, 0.69, 0.16], r: [0.105, 0.105, 0.07], color: '#1c1a1c', paint: 0.92, blend: 0.012, mirror: true }, // dark skin around the eyes
      ];
      const shape = { res: 112, min: [-0.46, -0.02, -0.4], max: [0.46, 1.02, 0.4], parts },
        body = REAL.sculpture(T3, 'chick', shape, mat('feather', { color: '#ffffff', vertexColors: true, vary: 0.06, bump: 0.002, scale: 80, sheenColor: '#dfe6f5' }));
      const root = new T3.Group(), seed = Math.floor(rng() * 1e5), eyes = [], lids = [];
      for (const sx of [1, -1]) {
        const e = eyeball(T3, mat, 0.078, o.eyes || '#d2741c', seed, { iris: 0.82, pupil: 0.48, glint: 0.1, sclera: '#15110f', lit: 0.5 });
        e.position.set(0.11 * sx, 0.69, 0.158);
        e.userData.sx = sx;
        eyes.push(e);
        const lid = new T3.Mesh(new T3.SphereGeometry(0.0815, 32, 16, 0, Math.PI * 2, 0, 1.25), mat('feather', { color: '#d9d6cf', vary: 0.06 }));
        lid.position.copy(e.position); lid.castShadow = false; lid.visible = false; lids.push(lid);
      }
      const beak = new T3.Mesh(new T3.ConeGeometry(0.036, 0.085, 20), mat('horn', { color: '#2c2f38', roughness: 0.32 }));
      beak.position.set(0, 0.615, 0.245); beak.rotation.x = Math.PI * 0.62;
      // The egg tooth: a small, hard white point on top of the bill near its tip, which a chick uses to break out of
      // the shell and which falls off within days. Large enough to read on a phone screen at a medium shot; a touch of
      // its own light keeps it white in the shade. options.eggTooth: false hides it, a number scales it.
      const tooth = new T3.Group(), ts = o.eggTooth === false ? 0 : typeof o.eggTooth === 'number' ? o.eggTooth : 1;
      if (ts) {
        const tm = mat('horn', { color: '#fbf8ef', roughness: 0.3, emissive: '#fff6e2', emissiveIntensity: 0.35 }),
          cap = new T3.Mesh(new T3.SphereGeometry(0.016, 20, 12), tm),
          point = new T3.Mesh(new T3.ConeGeometry(0.012, 0.03, 16), tm);
        cap.scale.set(1, 0.7, 1.15);
        point.rotation.x = Math.PI * 0.62; point.position.set(0, -0.006, 0.012);
        for (const m of [cap, point]) { m.castShadow = false; m.userData.cast = false; }
        tooth.add(cap, point);
        tooth.position.set(0, 0.606, 0.279); tooth.scale.setScalar(ts);
      }
      const feet = [1, -1].map(sx => { const f = new T3.Mesh(new T3.SphereGeometry(0.07, 20, 12), mat('horn', { color: '#22252d', roughness: 0.6 })); f.scale.set(1, 0.35, 1.5); f.position.set(0.11 * sx, 0.02, 0.13); return f; });
      // down: long on the body, shorter on the head, none on the eyes and the beak
      const lenAt = (x, y, z) => {
        const eye = Math.hypot(Math.abs(x) - 0.11, y - 0.69, (z - 0.17) * 0.8), bk = Math.hypot(x, y - 0.62, z - 0.24);
        return clamp((eye - 0.082) / 0.05) * clamp((bk - 0.035) / 0.05) * (y > 0.5 ? 0.55 : 1) * clamp(y / 0.06 + 0.3);
      };
      // down: a groom of soft, curling, frizzy strands in the colours of the skin they grow from (styles/_hair.js)
      const coat = groom(body, { style: 'down', color: 'surface', tip: '#ffffff', length: 0.07, seed: 41, region: (x, y, z) => (lenAt(x, y, z) > 0.05 ? 1 : 0), lenAt });
      root.add(body, coat, ...eyes, ...lids, beak, tooth, ...feet);
      return { root, update(t, env) {
        const cyc = (t + 1.7) % 3.9, blink = cyc < 0.2 ? Math.sin((cyc / 0.2) * PI) : 0, s = Math.floor(t * 0.5), k = clamp((t * 0.5 - s) / 0.3), e2 = k * k * (3 - 2 * k);
        root.rotation.y = lerp((noise.n1(s, 41) - 0.5) * 0.5, (noise.n1(s + 1, 41) - 0.5) * 0.5, e2) * 0.6;   // looks around in small, held moves
        root.rotation.z = Math.sin(t * 0.7) * 0.02 + Math.sin(t * 23) * 0.0025;                            // sways; shivers
        root.scale.set(1 + Math.sin(t * 1.9) * 0.008, 1 - Math.sin(t * 1.9) * 0.008, 1 + Math.sin(t * 1.9) * 0.008);
        const gx = (noise.n1(t * 0.4, 43) - 0.5) * 0.3, gy = (noise.n1(t * 0.33, 44) - 0.5) * 0.16;
        eyes.forEach((e, i) => { e.rotation.set(gy, gx, 0); lids[i].visible = blink > 0.03; lids[i].rotation.x = -1.1 + blink * 1.65; if (env) e.userData.look(env.cam, env.key); });
      } };
    },
  });
  // prettier-ignore
  REAL.subject('egg', {
    about: 'an egg: an ovoid shell that can crack and pip. options: { color, crack: 0…1 or a track [[time or @word, 0…1], …], pip: true | time | @word, speckle }',
    height: 0.62, wide: 0.76, focus: [0, 0.36, 0.2],
    build({ T3, o, rng, S }) {
      // the shape: wider low, narrower high (egg ratio ≈ 1.32), turned on a lathe
      const a = 0.31, R = 0.235, prof = [];
      for (let i = 0; i <= 48; i++) { const t = -1 + (2 * i) / 48, r = Math.sqrt(Math.max(0, 1 - t * t)) * (1 - 0.13 * t) * R; prof.push(new T3.Vector2(Math.max(r, 1e-4), (t + 1) * a)); }
      const geo = new T3.LatheGeometry(prof, 72);
      // the shell: speckled colour, and two masks in a second texture — r: where the crack runs (in the order it
      // opens), g: the pip hole. A crack grows by moving a threshold, so the textures are drawn once.
      const col = o.color || '#f2e6cc', W2 = 1024, H2 = 512, r = rng;
      const shell = R2.makeCanvas(W2, H2, true), sc = shell.getContext('2d');
      sc.fillStyle = col; sc.fillRect(0, 0, W2, H2);
      for (let i = 0; i < (o.speckle == null ? 900 : o.speckle); i++) { sc.fillStyle = R2.rgba(R2.shade(col, -0.25 - r() * 0.3), 0.12 + r() * 0.25); sc.beginPath(); sc.arc(r() * W2, r() * H2, 0.6 + r() * 2.2, 0, Math.PI * 2); sc.fill(); }
      const mask = R2.makeCanvas(W2, H2, true), mc = mask.getContext('2d');
      mc.fillStyle = '#000'; mc.fillRect(0, 0, W2, H2);
      // the crack: a jagged ring a little above the middle, starting at the front (u = 0) and opening both ways
      const v0 = H2 * 0.38, steps = 64;
      mc.lineWidth = 7; mc.lineJoin = 'miter'; mc.lineCap = 'round';
      for (const dir of [1, -1]) {
        let x = 0, y = v0;
        for (let k = 1; k <= steps; k++) {
          const nx = dir * (k / steps) * W2 * 0.5, ny = v0 + (r() - 0.5) * 34 + Math.sin(k * 1.7) * 6;
          const order = Math.round((k / steps) * 255);
          mc.strokeStyle = `rgb(${order},0,255)`;
          for (const off of [0, W2, -W2]) { mc.beginPath(); mc.moveTo(x + off, y); mc.lineTo(nx + off, ny); mc.stroke(); }
          if (k % 9 === 4) { // little side branches
            const bx = nx + dir * 8, by = ny + (r() < 0.5 ? -1 : 1) * (14 + r() * 16);
            for (const off of [0, W2, -W2]) { mc.beginPath(); mc.moveTo(nx + off, ny); mc.lineTo(bx + off, by); mc.stroke(); }
          }
          x = nx; y = ny;
        }
      }
      // the pip: an irregular hole at the front, just above the crack
      mc.globalCompositeOperation = 'lighter'; mc.fillStyle = 'rgb(0,255,0)';
      for (const off of [0, W2]) {
        mc.beginPath();
        for (let k = 0; k <= 14; k++) { const an = (k / 14) * Math.PI * 2, rr = 26 * (0.75 + r() * 0.5); mc.lineTo(off + Math.cos(an) * rr * 1.25, v0 - 30 + Math.sin(an) * rr); }
        mc.fill();
      }
      const tex = new T3.CanvasTexture(shell), mtex = new T3.CanvasTexture(mask);
      tex.colorSpace = T3.SRGBColorSpace; tex.wrapS = mtex.wrapS = T3.RepeatWrapping;
      mtex.minFilter = mtex.magFilter = T3.LinearFilter; mtex.generateMipmaps = false;
      const u = { tMask: { value: mtex }, uCrack: { value: 0 }, uPip: { value: 0 } };
      const m = new T3.MeshPhysicalMaterial({ map: tex, roughness: 0.55, sheen: 0.3, sheenColor: new T3.Color('#fff7e8'), sheenRoughness: 0.6 });
      m.onBeforeCompile = sh => {
        Object.assign(sh.uniforms, u);
        sh.fragmentShader = 'uniform sampler2D tMask; uniform float uCrack, uPip;\n' + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
          { vec4 mk = texture2D(tMask, vMapUv); float crack = step(0.5, mk.b) * step(mk.r, uCrack + 0.002) * step(0.002, uCrack);
            float hole = mk.g * uPip;
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.04, 0.035), max(crack * 0.92, hole * 0.97)); }`);
      };
      m.customProgramCacheKey = () => 'reely-egg';
      const egg = new T3.Mesh(geo, m), root = new T3.Group();
      egg.castShadow = egg.receiveShadow = true;
      root.add(egg);
      // the crack and the pip may be keyed to time or to a spoken word
      const track = v => (Array.isArray(v) ? v.map(([t, x]) => [S ? S.at(t) : +t, x]).sort((p, q) => p[0] - q[0]) : null),
        crackTrack = track(o.crack), pipAt = typeof o.pip === 'number' || typeof o.pip === 'string' ? (S ? S.at(o.pip) : +o.pip) : null;
      const at = (tr, t) => { let v = tr[0][1]; for (let i = 1; i < tr.length; i++) v = lerp(v, tr[i][1], R2.ease.ioSine(clamp((t - tr[i - 1][0]) / Math.max(1e-3, tr[i][0] - tr[i - 1][0])))); return v; };
      return { root, update(t) {
        u.uCrack.value = clamp(crackTrack ? at(crackTrack, t) : o.crack || 0);
        u.uPip.value = pipAt != null ? clamp((t - pipAt) / 0.3) : o.pip ? 1 : 0;
        if (u.uCrack.value > 0 && u.uCrack.value < 1) root.rotation.z = Math.sin(t * 31) * 0.012 * Math.sin(t * 2.3) ** 8; // a tap from inside, now and then
      } };
    },
  });
  // prettier-ignore
  REAL.subject('star', {
    about: 'a small fallen star: it glows, lights what is near it and hangs a halo in the haze. options: { color, height }',
    height: 0.5, floating: true, focus: [0, 0.3, 0],
    build({ T3, mat, o }) {
      const sh = new T3.Shape(), col = o.color || '#ffb24a';
      for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2 + Math.PI / 2, r = i % 2 ? 0.075 : 0.17; i ? sh.lineTo(Math.cos(a) * r, Math.sin(a) * r) : sh.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
      const g = new T3.ExtrudeGeometry(sh, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 4 });
      g.center();
      const m = new T3.Mesh(g, mat('glow', { emissive: col, emissiveIntensity: 3.5 })), root = new T3.Group(), y = o.height == null ? 0.3 : o.height;
      m.userData.cast = false; m.position.y = y;
      root.add(m);
      return { root, light: { color: col, intensity: 5, at: [0, y, 0], flicker: 0.12 }, update(t) { m.rotation.y = Math.sin(t * 0.6) * 0.5; m.rotation.z = Math.sin(t * 0.9) * 0.12; m.position.y = y + Math.sin(t * 1.3) * 0.015; } };
    },
  });

  // ── a shot in plain words ────────────────────────────────────────────────
  // 'penguin on snow at dawn, snow falling, slow push-in, close, rack focus on @feathers'
  // prettier-ignore
  const ALIAS = {
    set: { snowfield: 'snow', tundra: 'snow', glacier: 'ice', desert: 'sand', dunes: 'sand', sea: 'water', ocean: 'water', lake: 'water', stone: 'rock', rocks: 'rock', space: 'void', darkness: 'void', black: 'void', 'living room': 'room', home: 'room', indoors: 'room', interior: 'room', laboratory: 'lab', city: 'street', road: 'street', sidewalk: 'street', pavement: 'street' },
    light: { sunrise: 'dawn', sunset: 'golden', dusk: 'golden', 'golden hour': 'golden', noon: 'day', daylight: 'day', sunny: 'day', cloudy: 'overcast', grey: 'overcast', gray: 'overcast', moonlight: 'night', moonlit: 'night', spotlight: 'dramatic', dark: 'dramatic', clean: 'lab', 'portrait light': 'loop', 'portrait lighting': 'loop', 'loop light': 'loop', 'loop lighting': 'loop', 'rembrandt light': 'rembrandt', 'rembrandt lighting': 'rembrandt', 'window light': 'window', 'window-lit': 'window' },
    particles: { snowfall: 'snow', snowing: 'snow', 'snow falling': 'snow', 'falling snow': 'snow', motes: 'dust', bokeh: 'light', fireflies: 'light', fog: 'mist', foggy: 'mist', misty: 'mist', raining: 'rain', sparks: 'embers', plankton: 'spores', pollen: 'spores' },
    move: { 'push in': 'push-in', 'pull out': 'pull-out', 'pull back': 'pull-out', 'tilt up': 'tilt-up', pan: 'drift', glide: 'drift', crane: 'rise', 'locked off': 'static', still: 'static', 'hand-held': 'handheld' },
    size: { 'close-up': 'close', closeup: 'close', 'extreme close-up': 'macro', 'wide shot': 'wide', 'full shot': 'full', 'medium shot': 'medium', 'head and shoulders': 'portrait', 'head shot': 'headshot' },
  };
  const SIZE_NAMES = { wide: 1, full: 1, medium: 1, close: 1, macro: 1, portrait: 1, headshot: 1 };
  const FILLER = new Set('a an the on in at with and of to from by is are its it slow slowly gentle gently soft softly falling drifting standing floating shot camera lens light lit sky then while as over under behind through into very little some up down out'.split(' '));
  /** Turn a shot written as a sentence into the shot object. Unknown words are returned in `unknown`. */
  REAL.parse = function (text) {
    const out = {},
      unknown = [];
    let s = ' ' + String(text).toLowerCase().replace(/[.;]/g, ',') + ' ';
    const take = re => {
      const m = s.match(re);
      if (m) s = s.replace(m[0], ' , ');
      return m;
    };
    let m;
    if ((m = take(/rack(?:s|ing)? focus (?:to |on |at )?(@[^,]+?)(?=\s*,|\s*$)/))) out.focus = [[0, 'background'], [m[1].trim(), 'subject']]; // prettier-ignore
    else if ((m = take(/focus (?:on|at) (?:the )?(background|foreground|subject)/))) out.focus = m[1];
    if ((m = take(/(\d+)\s*mm/))) (out.camera = out.camera || {}).lens = +m[1];
    if ((m = take(/f\s*\/\s*(\d+(?:\.\d+)?)/))) (out.camera = out.camera || {}).fstop = +m[1];
    if ((m = take(/through (blinds|leaves|a window|window)/))) out.gobo = m[1].replace('a ', '');
    if ((m = take(/(?:,|^)\s*(?:in )?(?:a )?(3\/4|three[- ]quarter|profile|frontal|front)(?: (broad|short))?(?: view| angle)?(?=\s*,|\s*$)/)))
      (out.camera = out.camera || {}).angle = m[1] === 'profile' ? 'profile' : /front/.test(m[1]) ? 'front' : '3/4' + (m[2] ? ' ' + m[2] : '');
    // stage 16: what a person does in the set — walks in, sits, leans, holds a thing (options of the first subject)
    const doing = {};
    if ((m = take(/\b(?:walks|walking|walk) in(?: from (?:the )?(left|right))?/))) doing.walk = m[1] || 'left';
    if ((m = take(/\b(?:sits|sitting|seated)(?: (?:back )?(?:on|at) (?:the |a )?(?:sofa|couch|bench|stool))?/))) doing.pose = 'sit';
    else if ((m = take(/\b(?:leans|leaning)(?: (?:back )?(?:on|against) (?:the |a )?(?:bench|counter))?/))) doing.pose = 'lean';
    if ((m = take(/\b(?:holding|holds|with) (?:a |an |the |her |his )?(phone|smartphone|cup(?: of (?:coffee|tea))?|coffee|mug|mic|microphone)\b/)))
      doing.hold = /^mic/.test(m[1]) ? 'mic' : /phone/.test(m[1]) ? 'phone' : 'cup';
    // a head of hair (the cast's styles): 'with short hair', 'her hair in a bun', 'with a bob'
    if ((m = take(/\b(?:with (?:(?:her|his) )?(short|long|curly|buzzed) hair|(?:with )?(?:(?:her|his) )?hair (?:up )?in a (bun|bob)|with a (bun|bob))(?=[\s,])/)))
      doing.hair = (m[1] || m[2] || m[3]).replace('buzzed', 'buzz');
    // the speaker: the lips on the narration, the face, the hands and the emotion acting the say (stages 13–15)
    if ((m = take(/\b(?:talking|speaking|talks|speaks)(?: to (?:the )?(?:camera|lens|us|viewer))?(?=[\s,])/))) Object.assign(doing, { lips: true, act: 'auto' });
    // stage 17: the world changes inside the shot — a light that turns, weather that starts, a lamp switched on, breath, a screen
    const ANCH = '(@[^,]+?)(?=\\s*,|\\s*$)';
    const lightTo = take(new RegExp('\\b(?:turning|turns|fading|fades|going|goes|changing|changes) (?:in)?to ([a-z][a-z -]*?) (?:at|on|by) ' + ANCH));
    if ((m = take(new RegExp('\\b(rain|snow|mist|fog|(?:a )?blizzard) (?:starts|begins|comes|rolls in|sets in|falls)(?: to fall)? (?:at|on) ' + ANCH))))
      out.weather = [['@start', null], [m[2].trim(), { fog: 'mist', 'a blizzard': 'blizzard' }[m[1]] || m[1]]];
    if ((m = take(new RegExp('\\b(?:the |a )?(?:street ?)?(?:lamps?|lights?) (?:switch(?:es)?|turns?|comes?|goes?|flicks?|clicks?) on (?:at|on) ' + ANCH)))) out.practical = m[1].trim();
    if ((m = take(/(?:,|^)\s*(?:cold (?:air|breath)|(?:visible |frosty )?breath vapou?r|breath (?:shows|steams))(?=\s*,|\s*$)/))) out.cold = true;
    if ((m = take(new RegExp('\\b(?:a |the )?phone screen lights (?:up )?(?:her|his|the|their) face(?: (?:at|on) ' + ANCH + ')?')))) out.screen = m[1] ? m[1].trim() : true;
    if ((m = take(/(?:,|^)\s*(?:a |an )?(?:glowing |shining )?(?:voice )?wave ?form(?: in the air)?(?=\s*,|\s*$)/))) out.graphics = [{ type: 'waveform' }]; // stage 18: light in the air
    if ((m = take(/(?:,|^)\s*(heavy|thick|light|no|clear)? ?haze/))) out.haze = { heavy: 1, thick: 1, light: 0.3, no: 0, clear: 0 }[m[1]] == null ? 0.7 : { heavy: 1, thick: 1, light: 0.3, no: 0, clear: 0 }[m[1]];
    // every name (or alias) of `names` found in the sentence, in the order written; what is found is blanked out
    const find = names => {
      const hits = [];
      for (const n of Object.keys(names).sort((a, b) => b.length - a.length)) {
        const re = new RegExp('(^|[\\s,])' + n.replace(/[-\\^$*+?.()|[\]{}]/g, '\\$&').replace(/ /g, '\\s+') + '(?=[\\s,])');
        let mm;
        while ((mm = s.match(re))) {
          hits.push([mm.index, names[n]]);
          s = s.slice(0, mm.index) + mm[1] + ' , ' + s.slice(mm.index + mm[0].length);
        }
      }
      return hits.sort((a, b) => a[0] - b[0]).map(h => h[1]);
    };
    const table = (reg, alias, skip) => Object.assign(Object.fromEntries(Object.keys(reg).filter(k => !(skip && skip[k])).map(k => [k, k])), alias);
    // order matters where a word means two things: "snow falling" is weather, "on snow" (or a bare "snow") is the ground
    const onSet = take(/\bon (?:the |a )?(snow|ice|sand|rock|water|street)\b/),
      weather = find(table(REAL.particles, ALIAS.particles, Object.assign({ light: 1 }, REAL.sets))), // 'light' alone is too common a word: say bokeh
      sets = onSet ? [onSet[1]] : find(table(REAL.sets, ALIAS.set)),
      lights = find(table(REAL.lights, ALIAS.light)), // before the sizes: "portrait light" is a light, "portrait" a size
      size = find(table(SIZE_NAMES, ALIAS.size)),
      moves = find(table(REAL.moves, ALIAS.move)),
      looks = find(table(REAL.looks)),
      subjects = find(table(REAL.subjects));
    if (subjects.length) out.subject = subjects.length > 1 ? subjects : subjects[0];
    if (subjects.length && Object.keys(doing).length) {
      const first = { object: subjects[0], options: doing };
      out.subject = subjects.length > 1 ? [first, ...subjects.slice(1)] : first;
    }
    if (sets.length) out.set = sets[0];
    if (lights.length) out.light = lights[0];
    if (lightTo) {
      const to = table(REAL.lights, ALIAS.light)[lightTo[1].trim()];
      if (!to) unknown.push(...lightTo[1].trim().split(/\s+/));
      else out.light = [['@start', lights[0] || 'day'], [lightTo[2].trim(), to, 'ioSine']];
    }
    if (looks.length) out.look = looks[0];
    if (weather.length) out.particles = weather.length > 1 ? [...new Set(weather)] : weather[0];
    if (moves.length) (out.camera = out.camera || {}).move = moves[0];
    if (size.length) (out.camera = out.camera || {}).size = size.length > 1 ? [size[0], size[1]] : size[0];
    for (const w of s.split(/[\s,]+/)) if (w && !FILLER.has(w) && !/^\d+$/.test(w)) unknown.push(w);
    return { shot: out, unknown };
  };
})(typeof window !== 'undefined' ? window.Reel : globalThis.Reel);
