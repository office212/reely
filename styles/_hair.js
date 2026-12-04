/*!
 * styles/_hair.js — grooms for the realistic renderer: hair, fur, down, brows, lashes, stubble (loaded by styles/realistic.js)
 * ─────────────────────────────────────────────────────────────────────────────
 *   Reel.real.hair.spec({ style, color, melanin, … })      → the groom spec with its style's defaults filled in   (pure)
 *   Reel.real.hair.grow(surface, spec)                      → guides + interpolated child strands                  (pure)
 *   Reel.real.hair.lod({ frac, tier, total })               → { mode: 'strands' | 'cards', count, width }          (pure)
 *   Reel.real.hair.swing(sample, t)                         → the springs' lag per stiffness class                 (pure)
 *   Reel.real.hair.mesh({ T3, G, tier }, baseMesh, spec)    → a THREE.Mesh of camera-facing ribbons (in a subject's build: hair(mesh, spec))
 *
 * A groom spec: { style: 'short' | 'crop' | 'bob' | 'long' | 'curly' | 'bun' | 'braid' | 'bald' | 'fur-short' | 'fur-long' | 'down',
 *   color, melanin (0 blond … 1 black), red (0…1 pheomelanin), length, density, clump, curl, frizz, part, seed,
 *   region(x, y, z) → 0…1 (where it grows, and how densely), lenAt(x, y, z) → 0…1 (length there), collide: { at, r } (an
 *   ellipsoid the strands rest on), comb [x, y, z] (the flow), lift (0 flat … 1 straight out), gravity, width, roots }.
 *
 * Guides are grown from the masked area of a mesh (area-weighted, seeded): each a polyline bent by its flow, gravity, the
 * collider, a cut, curl. Children copy a guide with a root offset that clumps toward it at the tip, frizz and their own
 * length. The strands are shuffled once, so drawing the first n of them thins the groom evenly: that is the LOD.
 * Shading (in the mesh's shader): Kajiya-Kay diffuse, two Marschner-like lobes on tangents shifted along the root normal
 * (R white, TRT tinted and glinting), transmission when backlit, a density self-shadow by depth into the groom and the
 * root normal's turn from the key; coverage below a pixel as hashed alpha keyed to the strand — no temporal accumulation.
 * Everything is a pure function of the spec, the mesh and t.
 */
(function (R) {
  'use strict';
  const REAL = (R.real = R.real || {});
  const HAIR = (REAL.hair = REAL.hair || {});
  const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);

  // ── the styles ───────────────────────────────────────────────────────────
  // length: model units (a face's skull is ≈ 0.6 tall) · gd: guides per unit² of masked area at density 1 · children per
  // guide · seg: segments per strand · lift: 0 lies on the surface, 1 stands straight out · flow: how it is combed
  // prettier-ignore
  const STYLES = {
    short:       { length: 0.075, gd: 1500, children: 16, seg: 6,  lift: 0.32, gravity: 0.5,  clump: 0.45, curl: 0,    frizz: 0.12, flow: 'back',  width: 0.0036, melanin: 0.75 },
    crop:        { length: 0.03,  gd: 1700, children: 12, seg: 3,  lift: 0.55, gravity: 0.2,  clump: 0.3,  curl: 0,    frizz: 0.1,  flow: 'back',  width: 0.0032, melanin: 0.8 },
    bob:         { length: 0.36,  gd: 1300, children: 18, seg: 10, lift: 0.12, gravity: 1,    clump: 0.6,  curl: 0,    frizz: 0.06, flow: 'part',  width: 0.0038, melanin: 0.7, cut: -0.34 },
    long:        { length: 0.62,  gd: 1300, children: 18, seg: 13, lift: 0.1,  gravity: 1,    clump: 0.65, curl: 0.08, frizz: 0.08, flow: 'part',  width: 0.0038, melanin: 0.6 },
    curly:       { length: 0.2,   gd: 1100, children: 14, seg: 12, lift: 0.6,  gravity: 0.25, clump: 0.7,  curl: 1,    frizz: 0.3,  flow: 'part',  width: 0.0042, melanin: 0.9 },
    bun:         { length: 0.3,   gd: 1300, children: 14, seg: 9,  lift: 0.08, gravity: 0.3,  clump: 0.5,  curl: 0,    frizz: 0.06, flow: 'bun',   width: 0.0036, melanin: 0.55 },
    braid:       { length: 0.3,   gd: 1300, children: 14, seg: 9,  lift: 0.08, gravity: 0.3,  clump: 0.5,  curl: 0,    frizz: 0.06, flow: 'braid', width: 0.0036, melanin: 0.5, braid: 0.5 },
    bald:        { length: 0.012, gd: 900,  children: 4,  seg: 2,  lift: 0.7,  gravity: 0,    clump: 0.2,  curl: 0,    frizz: 0.2,  flow: 'back',  width: 0.0022, melanin: 0.5, fringe: true },
    'fur-short': { length: 0.026, gd: 1500, children: 6,  seg: 3,  lift: 0.55, gravity: 0.25, clump: 0.45, curl: 0,    frizz: 0.2,  flow: 'comb',  width: 0.004,  melanin: 0.3 },
    'fur-long':  { length: 0.06,  gd: 1300, children: 8,  seg: 4,  lift: 0.35, gravity: 0.6,  clump: 0.6,  curl: 0.05, frizz: 0.25, flow: 'comb',  width: 0.0045, melanin: 0.1, trans: 0.5 },
    down:        { length: 0.07,  gd: 1300, children: 10, seg: 4,  lift: 0.8,  gravity: 0.15, clump: 0.35, curl: 0.45, frizz: 0.6,  flow: 'comb',  width: 0.0045, melanin: 0.15 },
    brow:        { length: 0.024, gd: 9000, children: 3,  seg: 3,  lift: 0.18, gravity: 0,    clump: 0.2,  curl: 0,    frizz: 0.15, flow: 'comb',  width: 0.0016, melanin: 0.85 },
    lash:        { length: 0.014, gd: 0,    children: 1,  seg: 4,  lift: 1,    gravity: 0,    clump: 0,    curl: 0,    frizz: 0.05, flow: 'normal', width: 0.0011, melanin: 0.95, upcurl: 1 },
    stubble:     { length: 0.004, gd: 14000, children: 2, seg: 1,  lift: 0.6,  gravity: 0,    clump: 0,    curl: 0,    frizz: 0.3,  flow: 'comb',  width: 0.0012, melanin: 0.85 },
  };
  HAIR.STYLES = STYLES;
  const STYLE_NAMES = ['short', 'crop', 'bob', 'long', 'curly', 'bun', 'braid', 'bald', 'fur-short', 'fur-long', 'down'];
  HAIR.styles = STYLE_NAMES;

  /** Hair colour from melanin (0 white-blond … 1 black) and red (pheomelanin 0…1): a hex colour, the root's. */
  HAIR.melanin = function (m, red = 0) {
    m = clamp(+m || 0);
    red = clamp(+red || 0);
    // eumelanin darkens through brown to black; pheomelanin pulls the mid-tones to copper
    const e = Math.pow(m, 0.8),
      r = 0.92 * (1 - e) ** 1.35 + 0.03 + red * 0.35 * (1 - e * 0.7),
      g = 0.82 * (1 - e) ** 1.6 + 0.025 + red * 0.08 * (1 - e),
      b = 0.62 * (1 - e) ** 1.9 + 0.02 - red * 0.08 * (1 - e);
    const h = v => Math.round(clamp(v) * 255).toString(16).padStart(2, '0');
    return '#' + h(r) + h(g) + h(b);
  };

  /** The groom spec with the style's defaults: unknown style names throw with the list. */
  HAIR.spec = function (o) {
    o = typeof o === 'string' ? { style: o } : Object.assign({}, o || {});
    const style = o.style || 'short';
    const base = STYLES[style];
    if (!base) throw new Error(`hair style "${style}" is unknown (have: ${STYLE_NAMES.join(', ')})`);
    const s = Object.assign({}, base, o, { style });
    s.length = +s.length > 0 ? +s.length : base.length;
    s.density = s.density == null ? 1 : Math.max(0, +s.density);
    for (const k of ['clump', 'frizz']) s[k] = clamp(+s[k] || 0);
    s.curl = clamp(+s.curl || 0, 0, 2);
    s.seed = s.seed == null ? 7 : s.seed | 0;
    s.color = s.color || HAIR.melanin(s.melanin, s.red); // 'surface': every strand takes the colour of the skin it grows from
    s.part = s.part == null ? 'left' : s.part;
    return s;
  };

  // ── surfaces and roots ───────────────────────────────────────────────────
  /** Area-weighted root sampling over the masked part of a triangle mesh { position, normal, index }. */
  function roots(surface, spec, r) {
    const P = surface.position,
      Nn = surface.normal,
      I = surface.index || Uint32Array.from({ length: P.length / 3 }, (_, i) => i),
      mask = spec.region || (() => 1),
      tris = [],
      cdf = [];
    let total = 0;
    for (let k = 0; k < I.length; k += 3) {
      const a = I[k] * 3, b = I[k + 1] * 3, c = I[k + 2] * 3; // prettier-ignore
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2]; // prettier-ignore
      const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx; // prettier-ignore
      const area = 0.5 * Math.sqrt(cx * cx + cy * cy + cz * cz);
      const m = clamp(mask((P[a] + P[b] + P[c]) / 3, (P[a + 1] + P[b + 1] + P[c + 1]) / 3, (P[a + 2] + P[b + 2] + P[c + 2]) / 3));
      if (m <= 0 || !(area > 0)) continue;
      total += area * m;
      tris.push(a, b, c);
      cdf.push(total);
    }
    const n = Math.min(spec.maxGuides || 9000, Math.round(total * spec.gd * spec.density));
    const out = [];
    for (let i = 0; i < n; i++) {
      // stratified: one sample per equal slice of the area, so the roots spread evenly and the count is exact
      const x = ((i + r()) / n) * total;
      let lo = 0, hi = cdf.length - 1; // prettier-ignore
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (cdf[mid] < x) lo = mid + 1;
        else hi = mid;
      }
      const a = tris[lo * 3], b = tris[lo * 3 + 1], c = tris[lo * 3 + 2];
      let u = r(), v = r();
      if (u + v > 1) (u = 1 - u), (v = 1 - v);
      const w = 1 - u - v,
        p = [0, 1, 2].map(j => P[a + j] * w + P[b + j] * u + P[c + j] * v),
        nn = [0, 1, 2].map(j => Nn[a + j] * w + Nn[b + j] * u + Nn[c + j] * v),
        l = Math.hypot(nn[0], nn[1], nn[2]) || 1,
        Cc = surface.color;
      out.push({ p, n: [nn[0] / l, nn[1] / l, nn[2] / l], c: Cc ? [0, 1, 2].map(j => Cc[a + j] * w + Cc[b + j] * u + Cc[c + j] * v) : null });
    }
    return { roots: out, area: total };
  }
  HAIR.roots = (surface, spec) => roots(surface, HAIR.spec(spec), R.rng(((spec && spec.seed) | 0) + 101));

  const norm = v => {
    const l = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
  };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  /** A unit vector perpendicular to n, and a second one: the root's tangent plane. */
  const frame = n => {
    const u = norm(cross(Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], n));
    return [u, cross(n, u)];
  };

  /** The flow at a root: the direction the strand leaves the skin in, before gravity. */
  function flowAt(spec, p, n) {
    let comb;
    const f = spec.flow,
      c = spec.center || [0, 0, 0];
    if (spec.comb) comb = typeof spec.comb === 'function' ? spec.comb(p, n) : spec.comb;
    else if (f === 'back') comb = [0, -0.35, -1];
    else if (f === 'part') {
      const px = c[0] + (spec.part === 'left' ? 0.07 : spec.part === 'right' ? -0.07 : spec.part === 'center' ? 0 : +spec.part || 0);
      comb = p[2] > c[2] + 0.12 ? [Math.sign(p[0] - px || 1) * 2.6, 0.15, -0.6] : [Math.sign(p[0] - px || 1), -0.45, -0.3]; // the front is swept aside, off the face
    } else if (f === 'bun' || f === 'braid') comb = [(spec.bunAt || c)[0] - p[0], (spec.bunAt || c)[1] - p[1], (spec.bunAt || c)[2] - p[2]];
    else if (f === 'comb') comb = [0, -1, -0.7];
    else comb = n;
    // project the comb onto the skin's tangent plane, then lift it off the skin
    const cn = dot(comb, n),
      t = norm([comb[0] - n[0] * cn, comb[1] - n[1] * cn, comb[2] - n[2] * cn]),
      lift = spec.lift;
    return norm([t[0] * (1 - lift) + n[0] * (lift + 0.04), t[1] * (1 - lift) + n[1] * (lift + 0.04), t[2] * (1 - lift) + n[2] * (lift + 0.04)]);
  }

  /** Resample a polyline to n + 1 points evenly along its length, up to `upto` of it. */
  function resample(pts, n, upto = 1) {
    const L = [0];
    for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]));
    const total = L[L.length - 1] * upto,
      out = [];
    let j = 1;
    for (let i = 0; i <= n; i++) {
      const s = (i / n) * total;
      while (j < L.length - 1 && L[j] < s) j++;
      const k = L[j] > L[j - 1] ? clamp((s - L[j - 1]) / (L[j] - L[j - 1])) : 0;
      out.push([0, 1, 2].map(q => pts[j - 1][q] + (pts[j][q] - pts[j - 1][q]) * k));
    }
    return out;
  }

  /** One guide: a polyline of spec.seg + 1 points from its root. */
  function guide(spec, root, r, lenK) {
    const S = spec.seg,
      sub = S * 3,
      len = spec.length * lenK * (0.85 + 0.3 * r()),
      step = len / sub,
      col = spec.collide,
      pts = [root.p.slice()];
    let d = root.dir || flowAt(spec, root.p, root.n),
      p = root.p.slice(),
      upto = 1;
    const g = spec.gravity;
    for (let i = 1; i <= sub; i++) {
      // gravity bends it more the further out it is (a strand is a cantilever)
      const k = g * step * 24 * Math.min(1, 0.15 + i / sub);
      d = norm([d[0], d[1] - k, d[2]]);
      if (spec.upcurl) d = norm([d[0], d[1] + spec.upcurl * step * 22 * (i / sub), d[2]]); // lashes curl up
      let q = [p[0] + d[0] * step, p[1] + d[1] * step, p[2] + d[2] * step];
      if (col)
        for (const c of Array.isArray(col) ? col : [col]) {
          // rest on the colliders: a point inside an ellipsoid (grown by a little volume) is pushed back to its surface
          const off = 1 + 0.02 + (0.05 * i) / sub,
            e = [(q[0] - c.at[0]) / c.r[0], (q[1] - c.at[1]) / c.r[1], (q[2] - c.at[2]) / c.r[2]],
            m = Math.hypot(e[0], e[1], e[2]);
          if (m < off && m > 1e-6) {
            q = [c.at[0] + (e[0] / m) * off * c.r[0], c.at[1] + (e[1] / m) * off * c.r[1], c.at[2] + (e[2] / m) * off * c.r[2]];
            d = norm([q[0] - p[0], q[1] - p[1], q[2] - p[2]]);
          }
        }
      if ((spec.flow === 'bun' || spec.flow === 'braid') && spec.bunAt) {
        const b = spec.bunAt,
          dist = Math.hypot(q[0] - b[0], q[1] - b[1], q[2] - b[2]);
        if (dist < 0.035) {
          pts.push(q);
          upto = 1;
          break;
        }
        d = norm([d[0] * 0.7 + (b[0] - q[0]) * 2, d[1] * 0.7 + (b[1] - q[1]) * 2, d[2] * 0.7 + (b[2] - q[2]) * 2]);
      }
      pts.push(q);
      p = q;
      if (spec.cut != null && spec.center && q[1] < spec.center[1] + spec.cut) {
        upto = 1;
        break; // a blunt cut: the bob ends at the jaw
      }
    }
    if (pts.length < 2) pts.push([p[0] + d[0] * 1e-4, p[1] + d[1] * 1e-4, p[2] + d[2] * 1e-4]);
    const out = resample(pts, S, upto);
    if (spec.curl > 0) {
      // a helix around the strand's own path, opening from the root
      const ph = r() * Math.PI * 2,
        turns = (len / 0.05) * spec.curl,
        rad = 0.011 * spec.curl;
      for (let i = 1; i <= S; i++) {
        const a = out[i], b = out[i - 1], t = norm([a[0] - b[0], a[1] - b[1], a[2] - b[2]]), [u, v] = frame(t), s = i / S; // prettier-ignore
        const an = ph + s * turns * Math.PI * 2,
          k = rad * Math.min(1, s * 3);
        for (let q = 0; q < 3; q++) a[q] += (Math.cos(an) * u[q] + Math.sin(an) * v[q]) * k;
      }
    }
    return { pts: out, len };
  }

  /** The braid: three lobes wound down the back from the nape, each a handful of extra guides. */
  function braidGuides(spec, r) {
    const b = spec.bunAt,
      out = [],
      L = spec.braid || 0.5,
      S = spec.seg + 4;
    for (let lobe = 0; lobe < 3; lobe++)
      for (let k = 0; k < 14; k++) {
        const ox = (r() - 0.5) * 0.02, oz = (r() - 0.5) * 0.02, pts = []; // prettier-ignore
        for (let i = 0; i <= S; i++) {
          const s = i / S,
            ph = s * 7 * Math.PI + (lobe * Math.PI * 2) / 3,
            w = 0.03 * (1 - s * 0.5);
          pts.push([b[0] + Math.sin(ph) * w + ox, b[1] - s * L, b[2] - 0.02 - Math.cos(ph) * w * 0.6 + oz - s * 0.06]);
        }
        out.push({ pts: resample(pts, spec.seg), len: L, n: [0, 0, -1] });
      }
    return out;
  }
  /** The bun: strands wound round a ball at bunAt. */
  function bunGuides(spec, r) {
    const b = spec.bunAt,
      out = [],
      rad = spec.bunR || 0.07;
    for (let k = 0; k < 90; k++) {
      const a0 = r() * Math.PI * 2,
        tilt = (r() - 0.5) * 2.4,
        pts = [];
      for (let i = 0; i <= 12; i++) {
        const a = a0 + (i / 12) * Math.PI * 1.6,
          rr = rad * (0.75 + 0.25 * Math.sin(i * 0.7 + k));
        const x = Math.cos(a) * rr, y = Math.sin(a) * rr; // prettier-ignore
        pts.push([b[0] + x * Math.cos(tilt), b[1] + y, b[2] + x * Math.sin(tilt) - rad * 0.4]);
      }
      out.push({ pts: resample(pts, spec.seg), len: rad * 4, n: norm([pts[0][0] - b[0], pts[0][1] - b[1], pts[0][2] - b[2]]) });
    }
    return out;
  }

  /**
   * Grow a groom. surface: { position, normal, index } (typed arrays, the mesh's own space) or null with spec.roots
   * ([{ p, n, dir }]). Returns { guides, strands, seg, count, area, points: Float32Array (count × (seg+1) × 3),
   * tangents, normals (per strand: its root's), data (per strand: rand, spring class), length }.
   */
  HAIR.grow = function (surface, specIn) {
    const spec = HAIR.spec(specIn),
      r = R.rng(spec.seed * 7919 + 13),
      S = spec.seg;
    let rs, area = 0; // prettier-ignore
    if (spec.roots) rs = spec.roots.map(x => ({ p: x.p.slice(), n: norm(x.n || [0, 0, 1]), dir: x.dir && norm(x.dir) }));
    else {
      const got = roots(surface, spec, R.rng(spec.seed + 101));
      rs = got.roots;
      area = got.area;
    }
    const guides = rs.map(root => {
      const lk = spec.lenAt ? clamp(spec.lenAt(root.p[0], root.p[1], root.p[2])) : 1,
        g = guide(spec, root, r, Math.max(0.05, lk));
      g.n = root.n;
      g.c = root.c;
      return g;
    });
    if (spec.flow === 'braid' && spec.bunAt) guides.push(...braidGuides(spec, r));
    if (spec.flow === 'bun' && spec.bunAt) guides.push(...bunGuides(spec, r));
    if (spec.fringe) {
      // bald: a horseshoe of short hair round the back and the sides only
      for (const g of guides) if (g.pts[0][1] > (spec.center || [0, 0, 0])[1] + 0.08 || g.pts[0][2] > (spec.center || [0, 0, 0])[2] + 0.12) g.skip = true;
    }
    const live = guides.filter(g => !g.skip),
      C = Math.max(1, spec.children | 0),
      spacing = live.length && area ? Math.sqrt(area / live.length) : spec.length * 0.15,
      count = live.length * C,
      pts = new Float32Array(count * (S + 1) * 3),
      nrm = new Float32Array(count * 3),
      cols = new Float32Array(count * 3).fill(1),
      data = new Float32Array(count * 2);
    // the order the strands are drawn in: shuffled once, so the first n of them are an even thinning of the whole groom
    const order = Uint32Array.from({ length: count }, (_, i) => i);
    for (let i = count - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1)),
        t = order[i];
      order[i] = order[j];
      order[j] = t;
    }
    const lens = live.map(g => g.len),
      maxLen = Math.max(1e-6, ...lens);
    let s = 0;
    for (const g of live) {
      const [u, v] = frame(g.n),
        cls = Math.min(3, Math.floor((g.len / maxLen) * 4)); // spring class: long strands swing slower and further
      for (let c = 0; c < C; c++, s++) {
        const o = order[s],
          a = r() * Math.PI * 2,
          rad = c === 0 ? 0 : Math.sqrt(r()) * spacing * 0.75,
          off = [0, 1, 2].map(q => (Math.cos(a) * u[q] + Math.sin(a) * v[q]) * rad),
          lf = c === 0 ? 1 : 1 - 0.3 * r() * r(),
          fp = r() * 100,
          fz = spec.frizz * g.len * 0.18;
        for (let i = 0; i <= S; i++) {
          const t = (i / S) * lf,
            x = t * S,
            i0 = Math.min(S - 1, Math.floor(x)),
            k = x - i0,
            A = g.pts[i0],
            B = g.pts[i0 + 1],
            cl = 1 - spec.clump * Math.pow(t, 0.8), // clumping: the child's offset closes toward its guide at the tip
            fr = fz * t * t,
            w = (o * (S + 1) + i) * 3;
          for (let q = 0; q < 3; q++) pts[w + q] = A[q] + (B[q] - A[q]) * k + off[q] * cl + (q === 1 ? 0.6 : 1) * fr * Math.sin(fp + q * 2.1 + t * 9.0 + c);
        }
        nrm.set(g.n, o * 3);
        if (g.c && spec.color === 'surface') cols.set(g.c, o * 3);
        data[o * 2] = r();
        data[o * 2 + 1] = cls;
      }
    }
    // tangents from the finished points (central differences)
    const tan = new Float32Array(pts.length);
    for (let st = 0; st < count; st++)
      for (let i = 0; i <= S; i++) {
        const a = (st * (S + 1) + Math.max(0, i - 1)) * 3,
          b = (st * (S + 1) + Math.min(S, i + 1)) * 3,
          t = norm([pts[b] - pts[a], pts[b + 1] - pts[a + 1], pts[b + 2] - pts[a + 2]]);
        tan.set(t, (st * (S + 1) + i) * 3);
      }
    return { spec, guides: live.length, children: C, count, seg: S, area, spacing, points: pts, tangents: tan, normals: nrm, colors: cols, data, length: maxLen };
  };

  // ── level of detail ──────────────────────────────────────────────────────
  // the share of a groom's strands each tier draws when the subject fills half the frame or more
  // prettier-ignore
  const BUDGET = { ultra: 1, full: 0.8, draft: 0.4, preview: 0.25 };
  HAIR.BUDGET = BUDGET;
  /**
   * How to draw a groom: frac — the subject's share of the frame height; tier; total — its strands.
   * Close and at a recording tier: every strand (or the tier's share) as a thin ribbon. Smaller on screen, or a cheaper
   * tier: fewer strands drawn as wider cards with a strand texture, so the coverage of the coat stays the same.
   */
  HAIR.lod = function ({ frac, tier, total }) {
    const b = BUDGET[tier] == null ? BUDGET.draft : BUDGET[tier],
      size = clamp((+frac || 0) / 0.5, 0.06, 1),
      want = total * b * size,
      count = Math.max(Math.min(total, 64), Math.min(total, Math.round(want))),
      width = clamp(Math.sqrt((total * Math.min(1, b + 0.15)) / Math.max(1, count)), 1, 6),
      mode = width > 1.2 ? 'cards' : 'strands';
    return { mode, count, width: mode === 'cards' ? width : 1 };
  };

  // ── secondary motion ─────────────────────────────────────────────────────
  // four stiffness classes: the natural frequency (Hz) of a strand's spring, longest strands first
  HAIR.FREQ = [3.2, 2.4, 1.7, 1.2];
  HAIR.SWING = { span: 1.2, steps: 16, damping: 0.32 };
  /**
   * The lag of each spring class at time t: a damped spring's response to the root's motion, as a convolution of the
   * past — sample(τ) gives the groom's tip point at t − τ, in the groom's own space at t ([x, y, z]); sample(0) is the
   * rest point. Returns 4 offsets [x, y, z]: where the strands of each class hang relative to rest. Pure: no state.
   */
  HAIR.swing = function (sample, gain = 1) {
    const { span, steps, damping: z } = HAIR.SWING,
      p0 = sample(0),
      past = [];
    for (let k = 1; k <= steps; k++) past.push([(k / steps) * span, sample((k / steps) * span)]);
    return HAIR.FREQ.map(f => {
      const w = 2 * Math.PI * f,
        wd = w * Math.sqrt(1 - z * z),
        out = [0, 0, 0];
      let ws = 0;
      for (const [tau, p] of past) {
        const k = Math.exp(-z * w * tau) * Math.sin(wd * tau); // the spring's impulse response
        ws += k;
        for (let q = 0; q < 3; q++) out[q] += k * (p[q] - p0[q]);
      }
      // normalised to the kernel's area (a still root gives 0; a held offset gives that offset back)
      const nk = Math.abs(ws) > 1e-6 ? 1 / ws : 0;
      return out.map(v => v * nk * gain);
    });
  };

  // ── the GPU groom ────────────────────────────────────────────────────────
  // prettier-ignore
  const VERT = `attribute vec3 aTan; attribute vec3 aRootN; attribute vec4 aData; attribute vec3 aCol;
    uniform float uWidth, uWidthMul, uMinPx, uPxScale, uTime, uWind; uniform vec3 uSwing[4];
    varying vec3 vT, vN, vNw, vV, vCol; varying float vT01, vSide, vRand, vCov;
    void main(){
      float t = aData.x; vCol = aCol; vec3 p = position;
      vec3 sw = aData.w < 0.5 ? uSwing[0] : aData.w < 1.5 ? uSwing[1] : aData.w < 2.5 ? uSwing[2] : uSwing[3];
      p += sw * t * t;                                                            // the spring: the tip lags the root's motion
      p += vec3(sin(uTime * 1.7 + aData.z * 40.0), 0.0, cos(uTime * 1.3 + aData.z * 30.0)) * uWind * t * t;
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      float sc = length(modelViewMatrix[0].xyz);
      vec3 T = normalize(mat3(modelViewMatrix) * aTan), V = normalize(-mv.xyz), side = cross(T, V);
      side = length(side) > 1e-4 ? normalize(side) : vec3(1.0, 0.0, 0.0);
      float w = uWidth * uWidthMul * sc * mix(1.0, 0.3, t * t), px = -mv.z / uPxScale, ww = max(w, px * uMinPx);
      vCov = clamp(w / ww, 0.0, 1.0);
      mv.xyz += side * aData.y * ww * 0.5;
      vT = T; vN = normalize(normalMatrix * aRootN); vNw = normalize(mat3(modelMatrix) * aRootN); vV = -mv.xyz;
      vT01 = t; vSide = aData.y; vRand = aData.z;
      gl_Position = projectionMatrix * mv; }`;
  // prettier-ignore
  const FRAG = `uniform sampler2D tCard; uniform float uCard, uShift, uGloss, uOcc, uFogDen, uTrans;
    uniform vec3 uRoot, uTip, uKeyDir, uKeyCol, uAmbSky, uAmbGnd, uPointPos, uPointCol, uFogCol;
    varying vec3 vT, vN, vNw, vV, vCol; varying float vT01, vSide, vRand, vCov;
    float hash(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
    void main(){
      float a = vCov * (1.0 - smoothstep(0.82, 1.0, vT01) * 0.55);
      if (uCard > 0.5) a *= texture2D(tCard, vec2(vSide * 0.5 + 0.5 + vRand * 5.0, vT01 * 0.98 + 0.01)).a * 1.35;
      // hashed coverage: a pixel keeps the strand with the probability of its coverage — stable for a given frame
      if (a < hash(gl_FragCoord.xy + vRand * 97.0)) discard;
      vec3 T = normalize(vT), V = normalize(vV), N = normalize(vN), L = uKeyDir;
      vec3 base = mix(uRoot, uTip, smoothstep(0.0, 1.0, vT01)) * vCol * (0.78 + 0.44 * vRand);
      float occ = mix(uOcc, 1.0, pow(vT01, 0.65));                          // density self-shadow: deep in the groom is dark
      float lit = smoothstep(-0.4, 0.55, dot(N, L));                        // the head and the hair over it shade the far side
      float TL = dot(T, L), sinTL = sqrt(max(0.0, 1.0 - TL * TL));
      vec3 col = base * uKeyCol * mix(0.25, 1.0, sinTL) * lit * 0.3;         // Kajiya-Kay diffuse
      vec3 H = normalize(L + V), T1 = normalize(T + N * uShift), T2 = normalize(T - N * uShift * 1.8);
      float h1 = dot(T1, H), h2 = dot(T2, H);
      float r1 = pow(sqrt(max(0.0, 1.0 - h1 * h1)), 90.0), r2 = pow(sqrt(max(0.0, 1.0 - h2 * h2)), 24.0);
      float glint = 0.55 + 0.45 * sin(vT01 * 37.0 + vRand * 60.0);             // TRT glints wander along the strand
      col += uKeyCol * (vec3(r1) * 0.07 + base * r2 * glint * 0.45) * uGloss * lit * occ;
      float back = pow(max(0.0, dot(-V, L)), 3.0);                           // TT: light through the strands from behind
      col += uKeyCol * base * sqrt(base) * back * (0.35 + 0.65 * vT01) * uTrans;
      col += base * mix(uAmbGnd, uAmbSky, vNw.y * 0.5 + 0.5) * 1.1 * occ;
      vec3 Lp = uPointPos + vV; float d2 = dot(Lp, Lp); Lp = normalize(Lp);
      float tp = dot(T, Lp); col += base * uPointCol * (sqrt(max(0.0, 1.0 - tp * tp)) * 0.6 * occ + 0.5 * pow(max(0.0, dot(-V, Lp)), 3.0)) / (d2 + 0.05) * 0.08;
      float fd = length(vV); col = mix(uFogCol, col, exp(-uFogDen * uFogDen * fd * fd));
      gl_FragColor = vec4(col, 1.0); }`;
  HAIR.GLSL = { VERT, FRAG };

  let cardTex = null;
  /** The strand-alpha texture of a card: ~40 thin, tapering, slightly wavy strands across 256 px, drawn once. */
  function cardTexture(T3) {
    if (cardTex) return cardTex;
    const S = 256,
      cv = R.makeCanvas(S, S, true),
      c = cv.getContext('2d'),
      r = R.rng(4242);
    c.clearRect(0, 0, S, S);
    c.lineCap = 'round';
    for (let i = 0; i < 46; i++) {
      const x0 = r() * S,
        y1 = S * (0.55 + 0.45 * r()),
        wv = (r() - 0.5) * 10;
      c.strokeStyle = `rgba(255,255,255,${0.45 + 0.55 * r()})`;
      c.lineWidth = 1 + r() * 2.2;
      c.beginPath();
      c.moveTo(x0, 0);
      c.quadraticCurveTo(x0 + wv, y1 * 0.5, x0 + wv * 0.3, y1);
      c.stroke();
      for (const dx of [-S, S]) {
        c.beginPath();
        c.moveTo(x0 + dx, 0);
        c.quadraticCurveTo(x0 + dx + wv, y1 * 0.5, x0 + dx + wv * 0.3, y1);
        c.stroke();
      }
    }
    cardTex = new T3.CanvasTexture(cv);
    cardTex.wrapS = T3.RepeatWrapping;
    cardTex.name = 'reely-hair-card';
    return cardTex;
  }

  /** The surface arrays of a THREE geometry (positions, normals, index) in the mesh's own space. */
  const surfaceOf = geo => ({ position: geo.attributes.position.array, normal: geo.attributes.normal.array, color: geo.attributes.color ? geo.attributes.color.array : null, index: geo.index ? geo.index.array : null });

  /**
   * The groom as one mesh of camera-facing ribbons. env: { T3, G, tier } (realistic.js); base: the mesh it grows on (its
   * transform is copied) or null; spec: the groom spec. userData.groom carries what the renderer needs each frame.
   */
  HAIR.mesh = function (env, base, specIn) {
    const { T3, G } = env,
      spec = HAIR.spec(specIn),
      geoSrc = spec.geometry || (base && base.geometry),
      g = HAIR.grow(spec.roots ? null : surfaceOf(geoSrc), spec),
      S = g.seg,
      P = S + 1,
      nv = g.count * P * 2,
      pos = new Float32Array(nv * 3),
      tan = new Float32Array(nv * 3),
      rn = new Float32Array(nv * 3),
      cl = new Float32Array(nv * 3),
      dat = new Float32Array(nv * 4),
      idx = nv > 65535 ? new Uint32Array(g.count * S * 6) : new Uint16Array(g.count * S * 6);
    let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; // prettier-ignore
    for (let s = 0; s < g.count; s++) {
      for (let i = 0; i < P; i++) {
        const src = (s * P + i) * 3;
        for (const side of [-1, 1]) {
          const v = (s * P + i) * 2 + (side > 0 ? 1 : 0);
          for (let q = 0; q < 3; q++) {
            pos[v * 3 + q] = g.points[src + q];
            tan[v * 3 + q] = g.tangents[src + q];
            rn[v * 3 + q] = g.normals[s * 3 + q];
            cl[v * 3 + q] = g.colors[s * 3 + q];
          }
          dat[v * 4] = i / S;
          dat[v * 4 + 1] = side;
          dat[v * 4 + 2] = g.data[s * 2];
          dat[v * 4 + 3] = g.data[s * 2 + 1];
        }
        if (i === S) for (let q = 0; q < 3; q++) (lo[q] = Math.min(lo[q], g.points[src + q])), (hi[q] = Math.max(hi[q], g.points[src + q]));
      }
      for (let i = 0; i < S; i++) {
        const a = (s * P + i) * 2,
          o = (s * S + i) * 6;
        idx[o] = a;
        idx[o + 1] = a + 1;
        idx[o + 2] = a + 2;
        idx[o + 3] = a + 1;
        idx[o + 4] = a + 3;
        idx[o + 5] = a + 2;
      }
    }
    const geo = new T3.BufferGeometry();
    geo.setAttribute('position', new T3.BufferAttribute(pos, 3));
    geo.setAttribute('aTan', new T3.BufferAttribute(tan, 3));
    geo.setAttribute('aRootN', new T3.BufferAttribute(rn, 3));
    geo.setAttribute('aCol', new T3.BufferAttribute(cl, 3));
    geo.setAttribute('aData', new T3.BufferAttribute(dat, 4));
    geo.setIndex(new T3.BufferAttribute(idx, 1));
    geo.computeBoundingSphere();
    const U = v => ({ value: v }),
      lin = c => new T3.Color(c),
      surf = spec.color === 'surface',
      root = lin(surf ? '#ffffff' : spec.color),
      tip = spec.tip ? lin(spec.tip) : surf ? lin('#ffffff') : lin(spec.color).lerp(new T3.Color('#f3e2c0'), 0.18 * (1 - clamp(spec.melanin == null ? 0.5 : spec.melanin))),
      uniforms = {
        tCard: U(cardTexture(T3)), uCard: U(0), uWidth: U(spec.width), uWidthMul: U(1), uMinPx: U(1), uPxScale: U(1000), uTime: G.uTime, uWind: U(spec.wind == null ? spec.length * 0.04 : spec.wind),
        uSwing: U([0, 1, 2, 3].map(() => new T3.Vector3())), uShift: U(spec.shift == null ? 0.12 : spec.shift), uGloss: U(spec.gloss == null ? 1 : spec.gloss), uOcc: U(spec.occ == null ? 0.32 : spec.occ),
        uTrans: U(spec.trans == null ? 1.2 : spec.trans), uRoot: U(root.multiplyScalar(spec.rootDark == null ? 0.8 : spec.rootDark)), uTip: U(tip),
        uKeyDir: G.uKeyDir, uKeyCol: G.uKeyCol, uAmbSky: G.uAmbSky, uAmbGnd: G.uAmbGnd, uPointPos: G.uPointPos, uPointCol: G.uPointCol, uFogCol: G.uFogCol, uFogDen: G.uFogDen,
      }; // prettier-ignore
    const m = new T3.Mesh(geo, new T3.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: FRAG, side: T3.DoubleSide }));
    m.frustumCulled = false;
    m.castShadow = m.receiveShadow = false;
    m.userData.cast = false;
    m.userData.groom = { total: g.count, seg: S, guides: g.guides, spec, swingAt: [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2], gain: spec.swing == null ? 1 : spec.swing };
    if (base) {
      m.position.copy(base.position);
      m.rotation.copy(base.rotation);
      m.scale.copy(base.scale);
    }
    return m;
  };
  /** Draw `n` strands, `width`× as wide, as cards or as strands (the renderer calls this every frame from HAIR.lod). */
  HAIR.apply = function (mesh, l, pxScale) {
    const gm = mesh.userData.groom,
      u = mesh.material.uniforms;
    mesh.geometry.setDrawRange(0, l.count * gm.seg * 6);
    u.uCard.value = l.mode === 'cards' ? 1 : 0;
    u.uWidthMul.value = l.width;
    u.uPxScale.value = pxScale;
  };
})(typeof window !== 'undefined' ? window.Reel : globalThis.Reel);
