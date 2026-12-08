/* modules/multiplane.js — real depth: layered planes with parallax under the camera, and a lens stack (focus, depth of
 * field, bokeh, haze, vignette, grain) for every 2D style — the Disney multiplane camera for a 2D engine.
 *
 *   planes: [{ depth: 0.2, object: 'mountain', at: [300, 900], size: 700 }, { depth: 2.4, draw(ctx, S) { … } }, …]
 *   lens:   { focus: 1 | 'figure' | 'near' | '<plane id>' | [[time, target, ease], …], aperture: 0.5, bokeh: 'disc',
 *             haze: { color: '#cfe3f0', amount: 0.5 }, vignette: 0.3, grain: false }
 *
 * on a scene (scene-local times), or next to `scenes` (global times: '3:@word', 12.5). A scene's own `planes` add to the
 * video's; `planes: false` on a scene turns the video's off there. A scene's own `lens` replaces the video's; `lens: false`
 * turns it off there.
 *
 * A PLANE
 *   depth      0 (infinity) … 1 (the content: the scene's own actor, blocks and draw() ARE plane 1) … 3 (close foreground).
 *              Required. The style's background is the farthest plane: at the camera's bgParallax (0.35 by default).
 *   object     a library object ('tree'), drawn at `at` ([x, y], default the frame centre) `size` px (default 420) — or
 *   objects    a list of them: [{ object, at, size, flip, params, colors, alpha }, …] (a row of trees on one plane)
 *   draw       draw(ctx, S, plane): paints the plane in frame coordinates as authored (the camera at rest); S.text / S.mark
 *              report to the layout QA where they land. Painted every frame (it may move)
 *   block      { type: 'figure', … } — a block on this plane, on the scene's clock (scene planes only)
 *   track      'id' — one of the video's `tracks` shown on this plane (it leaves its own layer there); its keys are in the
 *              plane's coordinates, so the track keeps depth 1 (the plane's depth places it)
 *   id         a name: lens.focus and a camera key's focus can name it ('near' / 'far' name the nearest / farthest plane)
 *   from, to   when it is there (scene-local on a scene, global at video level); fade (0.35 s) is how long it takes
 *              to come and go — 0 for a cut. alpha 0…1. flip, params, colors as for S.obj
 *   blur       'auto' (default: the lens decides) · a number (px, whatever the focus) · false (always sharp)
 *
 * THE MOVE. A plane at depth d is drawn under the camera's layer matrix for d (Reel.camera.matrix(S, d) — the camera's
 * own model of a layer at that distance, the one tracks' `depth` uses): q = C + shake + z^d · R(rot) · (p − X_d),
 * X_d = C + d · (X − C). The travel of the frame centre scales by d, the zoom by z^d (a dolly's true perspective: a push-in
 * that grows the content by z grows a far plane by z^0.2 and a close one by z^2.6), and a roll and a shake turn and move
 * every plane alike — they are the camera's own. Without a camera every plane is where it was drawn (the identity).
 *
 * THE LENS. Out-of-focus planes blur by r = |depth − focus| × aperture × 24 px (at most 64 px; r is twice the Gaussian's σ).
 * focus: a depth (1, the default, is the content), 'figure' / 'content' (1), 'near' / 'foreground' (the nearest plane),
 * 'far' / 'background' (the farthest plane or the background), a plane's id — or a track [[time, target, ease], …]: a rack
 * focus (ease 'ioCubic' into each key). A camera key's `focus` is the same rack written with the camera's keys
 * (camera: [['@start', { zoom: 1, focus: 'near' }], ['@word', { zoom: 1.1, focus: 'figure' }, 'ioCubic']]); the lens's own
 * focus is then where it starts. aperture 0…1 (default 0.5); 0 keeps everything sharp. bokeh: 'disc' (default) · 'hex' ·
 * false — the bright points of a blurred plane (an isolated highlight: much brighter than what is around it) open into
 * discs (or hexagons) of the blur's size, screened over it. haze { color (default the page colour), amount 0…1 }: aerial
 * perspective, a plane at depth d < 1 is tinted toward the colour by amount × (1 − d) (the background too, at its depth).
 * vignette 0…1 darkens the corners; grain 0…1 (default false) is film grain — every pixel moves on every frame, so the
 * encoder pays for it (`reely check` measures it).
 *
 * TEXT IS NEVER BLURRED. A plane that is blurred (or hazed, or shadowed) is painted into a pooled frame buffer with its
 * fillText / strokeText held back: the labels it would have painted are replayed sharp over the blurred picture, under
 * the transform they were drawn with (a far label still lands where the camera puts it). The title, the captions and
 * the hud are painted after the world and are never touched. The layout QA hears every report where it lands (the
 * buffer is a frame context), and judges contrast on the rendered — blurred — pixels. A plane object reports a `plane`
 * mark (kind 'plane', with its depth and id): scenery, which no collision check judges.
 *
 * BOUNDED COST. Planes are sorted far to near. An object plane is painted once into a sprite (at the resolution it is
 * seen at, in quarter steps) and moved as a bitmap; its blurred copy is cached per radius (so it is blurred again only
 * while a rack focus moves). A full-frame plane (draw, block, track, the content, the background) is blurred only when
 * its radius is a device pixel or more. The blur is this file's own: the picture is scaled down by q (2…8, by the radius),
 * read back, blurred in JavaScript by three separable box passes with fractional radii (≈ a Gaussian) on premultiplied
 * floats, and scaled back up — the same numbers on every machine, CPU or GPU. No canvas is made per frame.
 *
 * STYLES KEEP THEIR LOOK. A style says how its out-of-focus planes read: style.planes = { blur: 'blur' | 'shadow' }, over
 * the table STYLE_BLUR below. 'blur' (the default) is the lens above. 'shadow' (papercut, origami: paper layers) keeps
 * every plane sharp and gives each plane but the content a cut-out shadow on what is behind it, offset by
 * 6 + |depth − focus| × aperture × 14 px down and to the right: the depth reads as the height of the paper. Haze,
 * vignette and grain are the same in both. A scene without planes and without a lens is painted exactly as before (this
 * hook declines it), and so is one whose lens has nothing to do (aperture 0, no haze, no vignette, no grain, no planes).
 *
 * WHO PAINTS. multiplane is a world hook (order 18, before droste and the camera): it owns a scene with planes or a lens and
 * hands modules/camera.js its own draw() — the camera keeps its moves, cover, border, snap and motion blur, and asks this
 * module to paint the background and the content, where the planes and the lens happen. A droste on the same scene is
 * refused, and so is a 3D style.
 *
 * Pure, for tests and other modules: Reel.multiplane.radius(depth, focus, aperture), .haze(depth, amount),
 * .matrix(state, depth) (the plane transform), .shadow(depth, focus, aperture), .boxRadius(sigma), .chooseQ(sigmaDev, min),
 * .blur(buf, w, h, sigma, tmp), .bokeh(buf, w, h, opts), .focusAt(keys, t), .norm(video), .claimed(id, i).
 */
(function (root) {
  'use strict';
  const R = root.Reel;
  const W = R.W,
    H = R.H,
    PLANE_KEYS = ['id', 'depth', 'object', 'objects', 'draw', 'block', 'track', 'at', 'size', 'flip', 'params', 'colors', 'alpha', 'from', 'to', 'fade', 'blur'],
    KINDS = ['object', 'objects', 'draw', 'block', 'track'],
    ITEM_KEYS = ['object', 'at', 'size', 'flip', 'params', 'colors', 'alpha'],
    LENS_KEYS = ['focus', 'aperture', 'bokeh', 'haze', 'vignette', 'grain'],
    HAZE_KEYS = ['color', 'amount'],
    BOKEH = ['disc', 'hex'],
    DEPTH_MAX = 3,
    BLUR_PER_DEPTH = 24, // px of blur radius per unit of depth away from the focus, at aperture 1
    BLUR_MAX = 64, // px: the most a plane blurs
    APERTURE = 0.5,
    SIZE = 420, // px: an object plane's default size
    FADE = 0.35, // s: a plane with from / to comes and goes in this long
    MIN_DEV = 1, // device px: a blur radius under this is left sharp
    PAD = 1.3, // an object's sprite is this much wider than its size (strokes and brushes reach past the 100 × 100 box)
    SHADOW_PX = 6, // paper planes: the cut-out shadow's offset in focus …
    SHADOW_PER = 14, // … plus this per unit of |depth − focus| × aperture
    SHADOW_INK = 'rgba(0, 0, 0, 0.26)',
    BOKEH_MAX = 24, // bright points per plane that open into bokeh
    BOKEH_LUMA = 0.8, // a point at least this bright (0…1) …
    BOKEH_STEP = 0.3, // … and this much brighter than its surroundings
    // how a style's out-of-focus planes read when it does not say (style.planes = { blur } wins): paper is layered, not lensed
    STYLE_BLUR = { papercut: 'shadow', origami: 'shadow' },
    THREE_D = { realistic: 1, three3d: 1, space: 1 },
    TARGETS = { figure: 'content', content: 'content', near: 'near', foreground: 'near', far: 'far', background: 'far' },
    num = v => typeof v === 'number' && isFinite(v),
    isObj = v => !!v && typeof v === 'object' && !Array.isArray(v),
    show = v => (typeof v === 'function' ? 'a function' : JSON.stringify(v)),
    clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v),
    smooth = k => k * k * (3 - 2 * k);
  const metaOf = () => root.__PAGE_META__ || R.meta || root.__VIDEO_META__ || {};

  function lev(a, b) {
    const m = a.length,
      n = b.length,
      d = [];
    for (let i = 0; i <= m; i++) d.push([i]);
    for (let j = 1; j <= n; j++) d[0][j] = j;
    for (let i = 1; i <= m; i++)
      for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[m][n];
  }
  const near = (w, list) => {
    const best = list.map(x => [x, lev(String(w).toLowerCase(), x.toLowerCase())]).sort((a, b) => a[1] - b[1])[0];
    return best && best[1] <= 2 ? ` — did you mean '${best[0]}'?` : '';
  };

  // ══════════════════════════ the maths: pure ═══════════════════════════════
  /** Blur radius (frame px; twice the Gaussian's σ) of a plane at `depth` with the lens focused at `focus`. */
  function radius(depth, focus, aperture) {
    const r = Math.abs(depth - focus) * (num(aperture) ? aperture : APERTURE) * BLUR_PER_DEPTH;
    return r > BLUR_MAX ? BLUR_MAX : r;
  }
  /** Aerial perspective: how far a plane at `depth` is tinted toward the haze colour (0 at the content and nearer). */
  const hazeOf = (depth, amount) => (num(amount) && amount > 0 && depth < 1 ? amount * clamp01(1 - depth) : 0);
  /** Paper planes: the cut-out shadow's offset (frame px) of a plane at `depth`. */
  const shadowOf = (depth, focus, aperture) => SHADOW_PX + Math.abs(depth - focus) * (num(aperture) ? aperture : APERTURE) * SHADOW_PER;
  const IDENT_ST = { x: W / 2, y: H / 2, zoom: 1, rot: 0, sx: 0, sy: 0, sr: 0, shake: 0 };
  /**
   * The plane transform [a, b, c, d, e, f] (frame coordinates) of a camera state for a plane at `depth` — the camera's own
   * layer matrix (modules/camera.js), so a plane and a track at the same depth move together. Identity without a camera.
   */
  function matrix(st, depth, out) {
    out = out || [1, 0, 0, 1, 0, 0];
    const C = R.camera && R.camera.core;
    if (!C) {
      out[0] = out[3] = 1;
      out[1] = out[2] = out[4] = out[5] = 0;
      return out;
    }
    return C.matrix(st || IDENT_ST, depth, out);
  }
  /**
   * One box pass's fractional radius n + f for a three-pass blur of σ (px): each pass carries the variance v = σ² / 3. The
   * kernel is 1 on |k| ≤ n and f on the two taps at n + 1 (over 2n + 1 + 2f), whose variance is
   * (n(n + 1)(2n + 1) / 3 + 2f(n + 1)²) / (2n + 1 + 2f): n is the widest whole box under v, and f is solved exactly.
   */
  function boxRadius(sigma) {
    if (!(sigma > 0)) return 0;
    const v = (sigma * sigma) / 3,
      n = Math.floor((Math.sqrt(1 + 12 * v) - 1) / 2),
      A = (n * (n + 1) * (2 * n + 1)) / 3,
      f = (v * (2 * n + 1) - A) / (2 * (n + 1) * (n + 1) - 2 * v);
    return n + (f < 0 ? 0 : f >= 1 ? 0.999999 : f);
  }
  /** The scale-down factor for a blur of σ device px: the blur then runs at about 1.6 px σ (the scale back up smooths what is left), never under `min`, at most 8. */
  function chooseQ(sigmaDev, min) {
    let q = Math.round(sigmaDev / 1.6);
    if (q > 8) q = 8;
    if (q < (min || 1)) q = min || 1;
    return q;
  }
  /**
   * One box pass along the rows of src into dst (w × h, RGBA interleaved), radius n + f (f: the weight of the two edge
   * taps), clamped at the edges: a running sum along each row.
   */
  function hpass(src, dst, w, h, n, f) {
    const norm = 1 / (2 * n + 1 + 2 * f),
      last = w - 1;
    for (let y = 0; y < h; y++) {
      const row = 4 * w * y;
      let a0 = 0,
        a1 = 0,
        a2 = 0,
        a3 = 0;
      for (let k = -n; k <= n; k++) {
        const i = row + 4 * (k < 0 ? 0 : k > last ? last : k);
        a0 += src[i];
        a1 += src[i + 1];
        a2 += src[i + 2];
        a3 += src[i + 3];
      }
      for (let x = 0, o = row; x < w; x++, o += 4) {
        const lo = x - n - 1,
          hi = x + n + 1,
          gone = x - n,
          il = row + 4 * (lo < 0 ? 0 : lo),
          ih = row + 4 * (hi > last ? last : hi),
          ig = row + 4 * (gone < 0 ? 0 : gone);
        dst[o] = (a0 + f * (src[il] + src[ih])) * norm;
        dst[o + 1] = (a1 + f * (src[il + 1] + src[ih + 1])) * norm;
        dst[o + 2] = (a2 + f * (src[il + 2] + src[ih + 2])) * norm;
        dst[o + 3] = (a3 + f * (src[il + 3] + src[ih + 3])) * norm;
        a0 += src[ih] - src[ig];
        a1 += src[ih + 1] - src[ig + 1];
        a2 += src[ih + 2] - src[ig + 2];
        a3 += src[ih + 3] - src[ig + 3];
      }
    }
  }
  /**
   * The same pass down the columns: one running sum per column (acc, 4w long), advanced a whole row at a time, so every
   * read and write runs along a row (the cache's order) — the same arithmetic as hpass, turned.
   */
  function vpass(src, dst, w, h, n, f, acc) {
    const norm = 1 / (2 * n + 1 + 2 * f),
      last = h - 1,
      rw = 4 * w;
    acc.fill(0, 0, rw);
    for (let k = -n; k <= n; k++) {
      const r = rw * (k < 0 ? 0 : k > last ? last : k);
      for (let x = 0; x < rw; x++) acc[x] += src[r + x];
    }
    for (let y = 0; y < h; y++) {
      const lo = y - n - 1,
        hi = y + n + 1,
        gone = y - n,
        rl = rw * (lo < 0 ? 0 : lo),
        rh = rw * (hi > last ? last : hi),
        rg = rw * (gone < 0 ? 0 : gone),
        o = rw * y;
      for (let x = 0; x < rw; x++) {
        dst[o + x] = (acc[x] + f * (src[rl + x] + src[rh + x])) * norm;
        acc[x] += src[rh + x] - src[rg + x];
      }
    }
  }
  let ACC = new Float32Array(0);
  /**
   * Blur buf (premultiplied RGBA floats, w × h) in place by σ px: three box passes each way, fractional radii — close to a
   * Gaussian, separable, and plain arithmetic (the same on every machine). tmp: a scratch array at least as long.
   */
  function blur(buf, w, h, sigma, tmp) {
    if (!(sigma > 0)) return buf;
    // each of the three passes carries a third of the variance σ² (see boxRadius)
    const rb = boxRadius(sigma),
      n = Math.floor(rb),
      f = rb - n;
    if (ACC.length < 4 * w) ACC = new Float32Array(4 * w);
    for (let k = 0; k < 3; k++) {
      hpass(buf, tmp, w, h, n, f);
      vpass(tmp, buf, w, h, n, f, ACC);
    }
    return buf;
  }
  /**
   * The bright points of a picture (premultiplied RGBA floats 0…255, w × h) that open into bokeh: a point at least
   * BOKEH_LUMA bright and BOKEH_STEP brighter than the brightest of eight samples `ring` px away (an isolated highlight, not a
   * bright wall), the brightest first, none within `apart` px of a brighter one, at most `max`. → [x, y, r, g, b, k, …]
   * (k: how far past the threshold, 0…1), written into `out` (n · 6 numbers); returns n.
   */
  function bokeh(buf, w, h, o, out) {
    const ring = Math.max(2, Math.round(o.ring || 2)),
      apart2 = (o.apart || ring) * (o.apart || ring),
      max = Math.min(o.max || BOKEH_MAX, Math.floor(out.length / 6)),
      // premultiplied brightness: what a pixel adds over what lies behind it (a bright dot's faint halo on a transparent
      // plane is dim) …
      lumaAt = (x, y) => {
        const k = 4 * (y * w + x);
        return (0.2126 * buf[k] + 0.7152 * buf[k + 1] + 0.0722 * buf[k + 2]) / 255;
      };
    const cand = [];
    for (let y = ring; y < h - ring; y++)
      for (let x = ring; x < w - ring; x++) {
        const k = 4 * (y * w + x),
          a = buf[k + 3];
        if (a < 48) continue;
        // … and the colour's own at the point itself (a dot the scale-down left partly covered is still that bright colour)
        const L = (0.2126 * buf[k] + 0.7152 * buf[k + 1] + 0.0722 * buf[k + 2]) / a;
        if (L < BOKEH_LUMA) continue;
        // the brightest of eight samples around it: a point light is brighter than all of them, an edge is not
        const dg = Math.round(ring * 0.7),
          around = Math.max(lumaAt(x - ring, y), lumaAt(x + ring, y), lumaAt(x, y - ring), lumaAt(x, y + ring), lumaAt(x - dg, y - dg), lumaAt(x + dg, y - dg), lumaAt(x - dg, y + dg), lumaAt(x + dg, y + dg));
        if (L - around < BOKEH_STEP) continue;
        cand.push([L, y * w + x]);
      }
    cand.sort((a, b) => b[0] - a[0] || a[1] - b[1]);
    let n = 0;
    for (const [L, idx] of cand) {
      if (n >= max) break;
      const x = idx % w,
        y = (idx - x) / w;
      let ok = true;
      for (let j = 0; j < n && ok; j++) {
        const dx = out[6 * j] - x,
          dy = out[6 * j + 1] - y;
        if (dx * dx + dy * dy < apart2) ok = false;
      }
      if (!ok) continue;
      const k = 4 * idx,
        a = buf[k + 3] / 255;
      out[6 * n] = x;
      out[6 * n + 1] = y;
      out[6 * n + 2] = buf[k] / a;
      out[6 * n + 3] = buf[k + 1] / a;
      out[6 * n + 4] = buf[k + 2] / a;
      out[6 * n + 5] = clamp01((L - BOKEH_LUMA) / (1 - BOKEH_LUMA) + 0.35) * Math.min(1, a * 1.6); // a point the scale-down thinned (partly covered) shines less
      n++;
    }
    return n;
  }
  /** The focus at time t of resolved keys [{ t, v, e }] (sorted): held before the first and after the last, eased into each. */
  function focusAt(keys, t) {
    if (!keys.length) return 1;
    if (t <= keys[0].t) return keys[0].v;
    for (let k = 1; k < keys.length; k++) {
      const b = keys[k];
      if (t < b.t) {
        const a = keys[k - 1],
          u = (t - a.t) / (b.t - a.t);
        return a.v + (b.v - a.v) * R.E(b.e || 'ioCubic')(u);
      }
    }
    return keys[keys.length - 1].v;
  }

  // ══════════════════════════ the spec ══════════════════════════════════════
  const kindOf = p => KINDS.find(k => p[k] != null);
  /** The planes and lens that apply to scene i of `video`: { planes: [spec + level, …], lens: { spec, level } | null }. */
  function specOf(video, i) {
    const sc = video && Array.isArray(video.scenes) && isObj(video.scenes[i]) ? video.scenes[i] : {},
      planes = [];
    if (sc.planes !== false && Array.isArray(video.planes)) video.planes.forEach((p, n) => isObj(p) && planes.push({ spec: p, level: 'video', n }));
    if (Array.isArray(sc.planes)) sc.planes.forEach((p, n) => isObj(p) && planes.push({ spec: p, level: 'scene', n }));
    let lens = null;
    if (isObj(sc.lens)) lens = { spec: sc.lens, level: 'scene' };
    else if (sc.lens !== false && isObj(video.lens)) lens = { spec: video.lens, level: 'video' };
    return { planes, lens };
  }
  /** Every scene's plane / lens summary for a video (what boot keeps, and what Reel.multiplane.norm returns for tests). */
  function norm(video) {
    const n = Array.isArray(video && video.scenes) ? video.scenes.length : 0,
      out = [];
    for (let i = 0; i < n; i++) out.push(specOf(video, i));
    return out;
  }
  /** Whether a lens does anything (else, with no planes, the scene is painted exactly as without this module). */
  function lensActive(l) {
    if (!l) return false;
    const s = l.spec,
      ap = num(s.aperture) ? s.aperture : APERTURE;
    return ap > 0 || (isObj(s.haze) && (s.haze.amount == null || s.haze.amount > 0)) || (num(s.vignette) && s.vignette > 0) || (num(s.grain) && s.grain > 0);
  }
  /** The camera key rows that carry a focus, for scene i: [{ row, level }] (the scene's own camera, else the video's). */
  function cameraFocus(video, i) {
    const sc = isObj(video.scenes[i]) ? video.scenes[i] : {},
      rows = cam => (Array.isArray(cam) ? cam : isObj(cam) && Array.isArray(cam.keys) ? cam.keys : []),
      own = sc.camera != null && sc.camera !== 'continue';
    const list = own ? rows(sc.camera) : rows(video.camera),
      level = own ? 'scene' : 'video';
    return list.filter(r => Array.isArray(r) && isObj(r[1]) && r[1].focus != null).map(row => ({ row, level }));
  }

  // ══════════════════════════ the player side ═══════════════════════════════
  const PER = [], // per scene: { planes, lens, on, … } (boot)
    MX = [1, 0, 0, 1, 0, 0],
    PTS = new Float32Array(BOKEH_MAX * 6),
    TEXTS = [], // the labels a blurred plane held back, replayed sharp
    TEXT_PROPS = ['font', 'fillStyle', 'strokeStyle', 'lineWidth', 'lineJoin', 'lineCap', 'miterLimit', 'globalAlpha', 'globalCompositeOperation', 'textAlign', 'textBaseline', 'direction', 'shadowColor', 'shadowBlur', 'shadowOffsetX', 'shadowOffsetY', 'filter', 'letterSpacing', 'wordSpacing', 'fontKerning'];
  let ready = false,
    nTexts = 0,
    holding = 0, // > 0 while a buffer's labels are held back
    depth = 0, // nested paints (a render inside a render): each level its own buffer
    F32 = new Float32Array(0),
    F32b = new Float32Array(0),
    GRAIN = null,
    VIG = { k: -1, g: null };

  /** A canvas of our own (made once and kept: the scale-down target of a blur — on the GPU like the frame, so scaling the
   * frame into it costs nothing, and reading the small picture back costs little). */
  function canvas(w, h) {
    const c = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(w, h) : root.document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }
  const ctx2d = c => c.getContext('2d');
  function floats(n) {
    if (F32.length < n) {
      F32 = new Float32Array(n);
      F32b = new Float32Array(n);
    }
  }
  /**
   * Scale src's region (sx, sy, sw, sh) down by q into dst (padded by `pad` source px all round), tint it toward `hz`,
   * blur it by σ source px and find its bokeh. → { q, ws, hs, n } (n bokeh points in PTS, in dst px). dst is resized when
   * it must be (cached canvases keep their size).
   */
  function shrinkBlur(src, sx, sy, sw, sh, pad, sigma, q, dst, hz, wantBokeh) {
    const ws = Math.max(1, Math.ceil((sw + 2 * pad) / q)),
      hs = Math.max(1, Math.ceil((sh + 2 * pad) / q));
    if (dst.width !== ws || dst.height !== hs) {
      dst.width = ws;
      dst.height = hs;
    }
    const c = ctx2d(dst);
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'source-over';
    c.clearRect(0, 0, ws, hs);
    c.imageSmoothingEnabled = true;
    c.imageSmoothingQuality = 'high';
    c.drawImage(src, sx, sy, sw, sh, pad / q, pad / q, sw / q, sh / q);
    if (hz && hz.k > 0) {
      c.globalCompositeOperation = 'source-atop';
      c.globalAlpha = hz.k;
      c.fillStyle = hz.color;
      c.fillRect(0, 0, ws, hs);
      c.globalCompositeOperation = 'source-over';
      c.globalAlpha = 1;
    }
    const img = c.getImageData(0, 0, ws, hs),
      d = img.data,
      len = ws * hs * 4;
    floats(len);
    const f = F32;
    for (let k = 0; k < len; k += 4) {
      const a = d[k + 3] / 255;
      f[k] = d[k] * a;
      f[k + 1] = d[k + 1] * a;
      f[k + 2] = d[k + 2] * a;
      f[k + 3] = d[k + 3];
    }
    const sq = sigma / q;
    const n = wantBokeh ? bokeh(f, ws, hs, { ring: Math.max(2, sq * 1.5), apart: Math.max(3, sq * 2.2), max: BOKEH_MAX }, PTS) : 0;
    blur(f, ws, hs, sq, F32b);
    for (let k = 0; k < len; k += 4) {
      const a = f[k + 3];
      if (a <= 0.01) {
        d[k] = d[k + 1] = d[k + 2] = d[k + 3] = 0;
        continue;
      }
      const s = 255 / a;
      d[k] = f[k] * s;
      d[k + 1] = f[k + 1] * s;
      d[k + 2] = f[k + 2] * s;
      d[k + 3] = a;
    }
    c.putImageData(img, 0, 0);
    return { q, ws, hs, n };
  }

  // ── labels held back: a blurred plane's fillText / strokeText are replayed sharp over it ──
  function hold(c) {
    if (c.__mpHold) return;
    const fill = c.fillText,
      stroke = c.strokeText;
    const rec = (self, kind, s, x, y, mw) => {
      let r = TEXTS[nTexts];
      if (!r) r = TEXTS[nTexts] = { m: [1, 0, 0, 1, 0, 0] };
      nTexts++;
      const t = self.getTransform();
      r.m[0] = t.a;
      r.m[1] = t.b;
      r.m[2] = t.c;
      r.m[3] = t.d;
      r.m[4] = t.e;
      r.m[5] = t.f;
      for (const p of TEXT_PROPS) r[p] = self[p];
      r.kind = kind;
      r.s = s;
      r.x = x;
      r.y = y;
      r.mw = mw;
    };
    c.fillText = function (s, x, y, mw) {
      if (holding) rec(this, 0, s, x, y, mw);
      else if (mw === undefined) fill.call(this, s, x, y);
      else fill.call(this, s, x, y, mw);
    };
    c.strokeText = function (s, x, y, mw) {
      if (holding) rec(this, 1, s, x, y, mw);
      else if (mw === undefined) stroke.call(this, s, x, y);
      else stroke.call(this, s, x, y, mw);
    };
    c.__mpHold = true;
  }
  /** Replay the held labels from `from` onto c (a frame context), each under the transform it was drawn with; alpha × a. */
  function replay(c, from, a) {
    if (nTexts <= from) return;
    c.save();
    for (let k = from; k < nTexts; k++) {
      const r = TEXTS[k];
      for (const p of TEXT_PROPS) if (r[p] !== undefined) c[p] = r[p];
      if (a < 1) c.globalAlpha = r.globalAlpha * a;
      c.setTransform(r.m[0], r.m[1], r.m[2], r.m[3], r.m[4], r.m[5]);
      const fn = r.kind ? c.strokeText : c.fillText;
      if (r.mw === undefined) fn.call(c, r.s, r.x, r.y);
      else fn.call(c, r.s, r.x, r.y, r.mw);
      r.fillStyle = r.strokeStyle = null; // let gradients and patterns go
    }
    c.restore();
    nTexts = from;
  }

  /** The frame buffer a plane is painted into (one per nesting level), its labels held back. */
  function buf(c) {
    const B = R.internals.buffer('multiplane:' + depth, true);
    hold(B);
    B.__zoom = c.__zoom;
    B.imageSmoothingEnabled = c.imageSmoothingEnabled;
    return B;
  }
  /** The base scale of a frame context. */
  const baseOf = c => (R.qa.base(c) || [c.__scale || 1, c.__scale || 1])[0];
  /** Set c to frame matrix m (frame coordinates) at base scale s. */
  const put = (c, s, m) => c.setTransform(s * m[0], s * m[1], s * m[2], s * m[3], s * m[4], s * m[5]);

  /** Cast a paper plane's cut-out shadow from what c paints next (offset frame px down-right; shadows ignore the transform). */
  function shadowOn(c, sh, s) {
    c.shadowColor = SHADOW_INK;
    c.shadowBlur = 0;
    c.shadowOffsetX = sh * 0.45 * s;
    c.shadowOffsetY = sh * 0.9 * s;
  }
  /**
   * The blurred picture of a painted full-frame buffer B, for plane (or part) e: scaled down by q into e's own small
   * canvas, tinted toward the haze, blurred by r frame px, its bokeh found. → e.blurred { q, ws, hs, n } (n points in e.pts).
   * Sharp (r under a device px) and untinted: null — B is the picture.
   */
  function blurred(e, B, r, hz, env) {
    const s = env.s,
      sigmaDev = (r * s) / 2;
    if (!(r * s >= MIN_DEV)) {
      if (hz && hz.k > 0) {
        B.save();
        B.setTransform(1, 0, 0, 1, 0, 0);
        B.globalCompositeOperation = 'source-atop';
        B.globalAlpha = hz.k;
        B.fillStyle = hz.color;
        B.fillRect(0, 0, B.canvas.width, B.canvas.height);
        B.restore();
      }
      return null;
    }
    const q = chooseQ(sigmaDev, 3),
      dst = e.small || (e.small = canvas(1, 1)),
      got = shrinkBlur(B.canvas, 0, 0, B.canvas.width, B.canvas.height, 0, sigmaDev, q, dst, hz, env.bokeh && r >= 4);
    if (!e.pts) e.pts = new Float32Array(BOKEH_MAX * 6);
    e.pts.set(PTS.subarray(0, got.n * 6));
    const b = e.blurredInfo || (e.blurredInfo = { q: 1, ws: 0, hs: 0, n: 0 });
    b.q = got.q;
    b.ws = got.ws;
    b.hs = got.hs;
    b.n = got.n;
    return b;
  }
  /**
   * Put a plane's picture onto c: e's blurred small canvas scaled back up (or the sharp buffer B), at alpha a, with a
   * cut-out shadow (paper styles); its bokeh over it; then the labels it held back, sharp.
   */
  function composite(c, e, B, b, r, sh, a, env, from) {
    const s = env.s;
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = a;
    c.globalCompositeOperation = 'source-over';
    c.filter = 'none';
    if (sh > 0) shadowOn(c, sh, s);
    if (b) {
      c.imageSmoothingEnabled = true;
      c.drawImage(e.small, 0, 0, b.ws, b.hs, 0, 0, b.ws * b.q, b.hs * b.q);
    } else c.drawImage(B.canvas, 0, 0);
    c.restore();
    if (b && b.n) {
      PTS.set(e.pts.subarray(0, b.n * 6));
      bokehPaint(c, env, r, b.n, a, (x, y, o) => ((o[0] = ((x + 0.5) * b.q) / s), (o[1] = ((y + 0.5) * b.q) / s)));
    }
    if (from != null) replay(c, from, a);
  }
  const PT = [0, 0];
  /** Paint n bokeh shapes from PTS onto c: at(x, y, out) maps a point to frame coordinates; their size is the blur's. */
  function bokehPaint(c, env, r, n, a, at) {
    const s = env.s,
      big = Math.max(5, r * 0.85),
      k0 = clamp01((r - 4) / 10) * a;
    if (!(k0 > 0)) return;
    c.save();
    c.setTransform(s, 0, 0, s, 0, 0);
    c.globalCompositeOperation = 'screen';
    for (let j = 0; j < n; j++) {
      at(PTS[6 * j], PTS[6 * j + 1], PT);
      const x = PT[0],
        y = PT[1],
        col = `rgb(${PTS[6 * j + 2] | 0}, ${PTS[6 * j + 3] | 0}, ${PTS[6 * j + 4] | 0})`,
        k = k0 * PTS[6 * j + 5];
      c.beginPath();
      if (env.bokeh === 'hex')
        for (let v = 0; v < 6; v++) {
          const th = (v * Math.PI) / 3;
          if (v) c.lineTo(x + big * Math.cos(th), y + big * Math.sin(th));
          else c.moveTo(x + big * Math.cos(th), y + big * Math.sin(th));
        }
      else c.arc(x, y, big, 0, Math.PI * 2);
      c.closePath();
      c.globalAlpha = 0.5 * k;
      c.fillStyle = col;
      c.fill();
      c.globalAlpha = 0.6 * k;
      c.lineWidth = Math.max(1, big * 0.1);
      c.strokeStyle = col;
      c.stroke();
    }
    c.restore();
  }

  /** How long a plane has been there: 0…1 from its from / to and fade (scene-local or global times). */
  function presence(e, S, local) {
    if (e.t0 === undefined) {
      const at = v => (e.level === 'video' ? R.timeAt(v) : S.at(v));
      e.t0 = e.spec.from == null ? -Infinity : at(e.spec.from);
      e.t1 = e.spec.to == null ? Infinity : at(e.spec.to);
    }
    const t = e.level === 'video' ? S.T : local,
      f = e.fade;
    if (t < e.t0 || t > e.t1) return 0;
    let k = 1;
    if (f > 0) {
      if (isFinite(e.t0)) k = Math.min(k, smooth(clamp01((t - e.t0) / f)));
      if (isFinite(e.t1)) k = Math.min(k, smooth(clamp01((e.t1 - t) / f)));
    }
    return k * e.alpha;
  }

  /**
   * Paint an object plane's items onto c (under matrix M, alpha a): each from a sprite painted once at the resolution it is
   * seen at (in quarter steps) and moved as a bitmap. `mark`: report each to the layout QA as a `plane` mark.
   */
  function paintItems(c, S, e, M, a, env, mark) {
    const s = env.s,
      seen = Math.hypot(M[0], M[1]) * s,
      res = Math.max(0.25, Math.ceil(seen * 4) / 4),
      st = env.style;
    for (const it of e.items) {
      const size = it.size,
        side = Math.min(2048, Math.ceil(size * PAD * res)),
        px = side / (size * PAD),
        half = (size * PAD) / 2,
        img = R.sprite(`mp:${st.id}:${S.ink}:${it.key}:${side}`, side, side, sc => {
          sc.setTransform(px, 0, 0, px, side / 2, side / 2);
          sc.__scale = px;
          R.objects.draw(sc, S, it.object, 0, 0, size, { k: 1, colors: it.colors, params: it.params, flip: it.flip, seed: it.seed });
        });
      c.save();
      put(c, s, M);
      c.translate(it.x, it.y);
      if (mark) R.qa.add({ kind: 'plane', scene: S.i, plane: e.id, depth: e.depth, object: it.object, x: -size / 2, y: -size / 2, w: size, h: size }, c);
      c.globalAlpha *= a * it.alpha;
      c.drawImage(img, -half, -half, half * 2, half * 2);
      c.restore();
    }
  }
  /** Report an object plane's items where they land without painting them (a cached picture stands in for them). */
  function markItems(c, S, e, M, env) {
    for (const it of e.items) {
      c.save();
      put(c, env.s, M);
      c.translate(it.x, it.y);
      R.qa.add({ kind: 'plane', scene: S.i, plane: e.id, depth: e.depth, object: it.object, x: -it.size / 2, y: -it.size / 2, w: it.size, h: it.size }, c);
      c.restore();
    }
  }

  /**
   * Paint plane e at its depth onto c: directly when it is sharp, else through a frame buffer — blurred, tinted, shadowed —
   * with its labels held back and replayed sharp. An object plane whose picture would be what it was (the same matrix,
   * blur, haze, alpha, style and ink) reuses the blurred picture it made last time.
   */
  function paintPlane(c, S, local, e, env) {
    const a = presence(e, S, local);
    if (!(a > 0)) return;
    const M = matrix(S.cam, e.depth, MX),
      lensed = e.blur === 'auto' && env.mode === 'blur',
      r = e.blur === false ? 0 : num(e.blur) ? e.blur : lensed ? radius(e.depth, env.f, env.ap) : 0,
      hz = env.haze ? hazeK(env, e.depth) : null,
      sh = env.mode === 'shadow' ? shadowOf(e.depth, env.f, env.ap) : 0,
      s = env.s,
      z0 = c.__zoom,
      was = S.ctx,
      viaBuf = r * s >= MIN_DEV || (hz && hz.k > 0);
    c.save();
    if (env.inset) {
      // a sheet with a border of its own (woodcut, blueprint…): the planes stay inside it, like the camera's picture
      c.setTransform(s, 0, 0, s, 0, 0);
      c.beginPath();
      c.rect(env.inset, env.inset, W - 2 * env.inset, H - 2 * env.inset);
      c.clip();
    }
    c.__zoom = Math.hypot(M[0], M[1]);
    try {
      if (e.kind === 'objects') {
        if (!viaBuf) {
          if (sh > 0) shadowOn(c, sh, s);
          return paintItems(c, S, e, M, a, env, true);
        }
        const key = `${M.map(v => v.toFixed(4)).join(',')}|${((r * s) / 2).toFixed(2)}|${hz ? hz.color + hz.k.toFixed(4) : ''}|${env.style.id}|${S.ink}|${env.bokeh}|${s}`;
        if (e.key === key && e.ready) {
          markItems(c, S, e, M, env);
          return composite(c, e, null, e.ready, r, sh, a, env, null);
        }
        const B = buf(c);
        paintItems(B, S, e, M, 1, env, true);
        const b = blurred(e, B, r, hz, env);
        e.key = b ? key : null;
        e.ready = b;
        return composite(c, e, B, b, r, sh, a, env, null);
      }
      const T = viaBuf || sh > 0 ? buf(c) : c,
        from = nTexts;
      T.save();
      put(T, s, M);
      if (T === c) T.globalAlpha *= a;
      else T.__zoom = c.__zoom;
      S.ctx = T;
      if (T !== c) holding++;
      try {
        if (e.kind === 'draw') e.spec.draw(T, S, e.spec);
        else if (e.kind === 'block') {
          const P = e.proxy || (e.proxy = Object.create(S, { blocks: { value: [e.spec.block], writable: true } }));
          R.blocks.render(T, P);
        } else R.tracks.paint(T, e.spec.track, S.T, S);
      } finally {
        if (T !== c) holding--;
        S.ctx = was;
        T.restore();
      }
      if (T !== c) composite(c, e, T, blurred(e, T, r, hz, env), r, sh, a, env, from);
    } finally {
      if (z0 === undefined) delete c.__zoom;
      else c.__zoom = z0;
      c.restore();
    }
  }
  /** The haze a plane at depth d takes now: { color, k } (shared scratch). */
  const HZ = { color: '#000', k: 0 };
  function hazeK(env, d) {
    const k = hazeOf(d, env.haze.amount);
    if (!(k > 0)) return null;
    HZ.color = env.haze.color;
    HZ.k = k;
    return HZ;
  }

  /** The background (the farthest plane, at the camera's parallax) or the content (plane 1), blurred when out of focus. */
  function paintPart(c, part, env, d, slot) {
    const s = env.s,
      r = env.mode === 'blur' ? radius(d, env.f, env.ap) : 0,
      hz = env.haze ? hazeK(env, d) : null;
    if (!(r * s >= MIN_DEV) && !(hz && hz.k > 0)) return part(c);
    const B = buf(c),
      from = nTexts,
      t = c.getTransform();
    B.setTransform(t.a, t.b, t.c, t.d, t.e, t.f);
    holding++;
    try {
      part(B);
    } finally {
      holding--;
    }
    composite(c, slot, B, blurred(slot, B, r, hz, env), r, 0, 1, env, from);
  }

  /** The focus now (a depth) in scene S. */
  function focusNow(P, S, local) {
    if (!P.keys) {
      // resolved on the first frame: times through the scene's anchors (or the video's), targets to depths
      const keys = [],
        L = P.lens;
      for (const k of P.focusRows) {
        const t = k.level === 'video' ? R.timeAt(k.row[0]) : S.at(k.row[0]);
        keys.push({ t, v: P.target(k.row[1]), e: k.row[2], global: k.level === 'video' });
      }
      P.keys = keys.sort((a, b) => a.t - b.t);
      P.global = keys.length && keys[0].global;
      P.f0 = L ? P.target(L.focus) : 1;
    }
    if (!P.keys.length) return P.f0;
    return focusAt(P.keys, P.global ? S.T : local);
  }

  /** Film grain: a seeded noise tile (made once), shifted per frame. */
  function grain(c, S, amount) {
    if (!GRAIN) {
      const n = 256,
        cv = canvas(n, n),
        g = ctx2d(cv),
        img = g.createImageData(n, n),
        rng = R.rng(R.seedOf('multiplane:grain'));
      for (let k = 0; k < img.data.length; k += 4) {
        const v = 128 + ((rng() + rng() + rng() - 1.5) * 150) | 0;
        img.data[k] = img.data[k + 1] = img.data[k + 2] = v < 0 ? 0 : v > 255 ? 255 : v;
        img.data[k + 3] = 255;
      }
      g.putImageData(img, 0, 0);
      GRAIN = { cv, pat: null, n };
    }
    if (!GRAIN.pat) GRAIN.pat = c.createPattern(GRAIN.cv, 'repeat');
    const f = Math.round(S.T * 24),
      h = R.seedOf('multiplane:grain', f),
      ox = h % GRAIN.n,
      oy = ((h / GRAIN.n) | 0) % GRAIN.n;
    c.save();
    c.setTransform(1, 0, 0, 1, -ox, -oy);
    c.globalCompositeOperation = 'overlay';
    c.globalAlpha = clamp01(amount) * 0.55;
    c.fillStyle = GRAIN.pat;
    c.fillRect(ox, oy, c.canvas.width, c.canvas.height);
    c.restore();
  }
  function vignette(c, amount, s) {
    if (VIG.k !== amount) {
      const g = c.createRadialGradient(W / 2, H / 2, H * 0.28, W / 2, H / 2, Math.hypot(W, H) / 2);
      g.addColorStop(0, 'rgba(0, 0, 0, 0)');
      g.addColorStop(1, `rgba(0, 0, 0, ${(0.75 * clamp01(amount)).toFixed(4)})`);
      VIG.k = amount;
      VIG.g = g;
    }
    c.save();
    c.setTransform(s, 0, 0, s, 0, 0);
    c.fillStyle = VIG.g;
    c.fillRect(0, 0, W, H);
    c.restore();
  }

  /** How the active style's out-of-focus planes read: 'blur' or 'shadow'. */
  function modeOf(st) {
    const own = st && st.planes && st.planes.blur;
    if (own === 'blur' || own === 'shadow') return own;
    return (st && STYLE_BLUR[st.id]) || 'blur';
  }
  const traitsOf = st => (R.camera && R.camera.core && R.camera.core.traits ? R.camera.core.traits(st) : { parallax: 0.35, frame: 0 });

  /**
   * One paint of scene S at one nesting level (a render inside a render — Reel.marks with hooks, a transition's two
   * pictures — gets a level of its own): what the draw() handed to the camera reads. Made once per scene and level.
   */
  function levelOf(P, S, n) {
    let V = P.levels[n];
    if (V) return V;
    V = P.levels[n] = { ctx: null, draw: null, local: 0, rig: false, bgDepth: 0.35, bgCalls: 0, bg: {}, content: {}, env: { s: 1, f: 1, ap: 0, mode: 'blur', haze: null, bokeh: null, inset: 0, style: null } };
    const d2 = c => (d2.background(c), d2.content(c), d2.decorate(c));
    d2.background = c => {
      c = c || V.ctx;
      // a sheet with a border (woodcut, blueprint…): the camera paints the sheet as authored first — the border on the
      // lens stays sharp; the moving picture inside it is the plane
      if (V.bgCalls++ === 0 && V.env.inset && V.rig) return V.draw.background(c);
      paintPart(c, V.draw.background, V.env, V.bgDepth, V.bg);
    };
    d2.content = c => {
      c = c || V.ctx;
      const list = P.planes;
      let k = 0;
      for (; k < list.length && list[k].depth < 1; k++) paintPlane(c, S, V.local, list[k], V.env);
      paintPart(c, V.draw.content, V.env, 1, V.content);
      for (; k < list.length; k++) paintPlane(c, S, V.local, list[k], V.env);
    };
    d2.decorate = c => V.draw.decorate(c || V.ctx);
    V.d2 = d2;
    return V;
  }
  /** The world hook's work for scene S (see WHO PAINTS). */
  function paint(ctx, S, local, draw, P) {
    const st = R.internals.activeStyle(),
      tr = traitsOf(st),
      camDef = R.ext && R.ext('camera'),
      rig = camDef && R.camera.core.rig(S.i),
      L = P.lens,
      V = levelOf(P, S, depth),
      env = V.env;
    env.s = baseOf(ctx);
    env.style = st;
    env.mode = modeOf(st);
    env.f = focusNow(P, S, local);
    env.ap = L ? L.aperture : 0;
    env.bokeh = L ? L.bokeh : null;
    env.haze = L && L.haze ? L.haze : null;
    env.inset = tr.frame || 0;
    V.ctx = ctx;
    V.draw = draw;
    V.local = local;
    V.bgDepth = rig ? rig.parallax : tr.parallax;
    V.rig = !!rig;
    V.bgCalls = 0;
    const d2 = V.d2;
    depth++;
    try {
      const owned = rig ? camDef.world.call(camDef, ctx, S, local, d2) !== false : false;
      if (!owned) {
        V.rig = false;
        if (env.inset && L && (radius(V.bgDepth, env.f, env.ap) * env.s >= MIN_DEV || (env.haze && hazeOf(V.bgDepth, env.haze.amount) > 0))) {
          draw.background(ctx);
          ctx.save();
          ctx.setTransform(env.s, 0, 0, env.s, 0, 0);
          ctx.beginPath();
          ctx.rect(env.inset, env.inset, W - 2 * env.inset, H - 2 * env.inset);
          ctx.clip();
          V.bgCalls = 1;
          d2.background(ctx);
          ctx.restore();
        } else d2.background(ctx);
        d2.content(ctx);
        draw.decorate(ctx);
      }
      if (L && L.vignette > 0) vignette(ctx, L.vignette, env.s);
      if (L && L.grain > 0) grain(ctx, S, L.grain);
    } finally {
      depth--;
      V.ctx = V.draw = null;
    }
  }

  /** Normalise the lens of a scene: { focus, aperture, bokeh, haze, vignette, grain } (validate() has checked it). */
  function lensOf(l) {
    if (!l) return null;
    const s = l.spec,
      hz = isObj(s.haze) ? { color: s.haze.color || metaOf().bg || '#ffffff', amount: s.haze.amount == null ? 0.5 : s.haze.amount } : null;
    return {
      level: l.level,
      focus: Array.isArray(s.focus) ? (s.focus[0] || [])[1] : s.focus == null ? 1 : s.focus,
      rack: Array.isArray(s.focus) ? s.focus : null,
      aperture: num(s.aperture) ? s.aperture : APERTURE,
      bokeh: s.bokeh === false ? null : s.bokeh || 'disc',
      haze: hz,
      vignette: num(s.vignette) ? s.vignette : 0,
      grain: num(s.grain) ? s.grain : 0,
    };
  }
  /** A focus target → a depth, for the planes of one scene (validate() has checked the name). */
  function targetFn(planes, bgDepth) {
    return t => {
      if (num(t)) return t;
      const k = TARGETS[t];
      if (k === 'content') return 1;
      const ds = planes.map(e => e.depth);
      if (k === 'near') return ds.length ? Math.max(1, ...ds) : 1;
      if (k === 'far') return Math.min(bgDepth, ...ds);
      const e = planes.find(x => x.id === t);
      return e ? e.depth : 1;
    };
  }
  /** Scene i's plane entries, sorted far to near (stable: equal depths keep their order). */
  function entries(list) {
    return list
      .map(({ spec, level }) => {
        const kind = kindOf(spec),
          items =
            kind === 'object'
              ? [spec]
              : kind === 'objects'
                ? spec.objects
                : null;
        return {
          spec,
          level,
          kind: items ? 'objects' : kind,
          id: spec.id == null ? null : spec.id,
          depth: spec.depth,
          alpha: num(spec.alpha) ? spec.alpha : 1,
          fade: num(spec.fade) ? spec.fade : spec.from != null || spec.to != null ? FADE : 0,
          blur: spec.blur == null ? 'auto' : spec.blur,
          items: items
            ? items.map((it, n) => {
                const at = Array.isArray(it.at) ? R.aspect.point(it.at) : Array.isArray(spec.at) ? R.aspect.point(spec.at) : [W / 2, H / 2], // at: in the 9:16 frame (the aspect map)
                  size = num(it.size) ? it.size : num(spec.size) ? spec.size : SIZE,
                  o = { object: it.object, params: it.params || (kind === 'object' ? spec.params : undefined), colors: it.colors || (kind === 'object' ? spec.colors : undefined), flip: !!(it.flip != null ? it.flip : spec.flip) };
                return Object.assign(o, { x: at[0], y: at[1], size, alpha: num(it.alpha) && kind === 'objects' ? it.alpha : 1, seed: n, key: JSON.stringify([o.object, size, o.flip, o.params || null, o.colors || null]) });
              })
            : null,
        };
      })
      .map((e, n) => ((e.n = n), e))
      .sort((a, b) => a.depth - b.depth || a.n - b.n);
  }

  // ══════════════════════════ the build's checks ════════════════════════════
  function checkPlane(p, where, level, video, out) {
    if (!isObj(p)) return out.push(`${where}: a plane is { depth: 0…3, object | objects | draw | block | track, … } — got ${show(p)}`);
    for (const k of Object.keys(p)) if (!PLANE_KEYS.includes(k)) out.push(`${where}: unknown key '${k}'${near(k, PLANE_KEYS)} — a plane takes ${PLANE_KEYS.join(', ')}`);
    if (!num(p.depth) || p.depth < 0 || p.depth > DEPTH_MAX)
      out.push(`${where}.depth: ${p.depth == null ? 'every plane needs a depth' : `got ${show(p.depth)}`} — 0 (infinity) … 1 (the content) … ${DEPTH_MAX} (close foreground), e.g. depth: 0.3`);
    const kinds = KINDS.filter(k => p[k] != null);
    if (kinds.length !== 1)
      out.push(`${where}: ${kinds.length ? `${kinds.join(' and ')} — give one` : 'nothing to show — give it one of'} object, objects, draw, block or track`);
    const obj = (name, w) => {
      if (typeof name !== 'string' || !R.objects.has(name)) out.push(`${w}: ${show(name)} is not a library object${typeof name === 'string' ? near(name, R.objects && R.objects.names ? R.objects.names() : []) : ''} — use one of the object catalog's names ('tree', 'mountain', 'cloud', …)`);
    };
    const pt = (v, w) => {
      if (v != null && !(Array.isArray(v) && v.length === 2 && v.every(num))) out.push(`${w}: [x, y] in frame px as authored (the camera at rest) — got ${show(v)}`);
    };
    const size = (v, w) => {
      if (v != null && !(num(v) && v > 0 && v <= 4000)) out.push(`${w}: px, above 0 (at most 4000) — got ${show(v)}`);
    };
    pt(p.at, `${where}.at`);
    size(p.size, `${where}.size`);
    if (p.object != null) obj(p.object, `${where}.object`);
    if (p.objects != null) {
      if (!Array.isArray(p.objects) || !p.objects.length) out.push(`${where}.objects: a list of { object, at, size, flip, params, colors, alpha } — got ${show(p.objects)}`);
      else
        p.objects.forEach((it, n) => {
          const w = `${where}.objects[${n}]`;
          if (!isObj(it)) return out.push(`${w}: { object: 'tree', at: [x, y], size } — got ${show(it)}`);
          for (const k of Object.keys(it)) if (!ITEM_KEYS.includes(k)) out.push(`${w}: unknown key '${k}'${near(k, ITEM_KEYS)} — an item takes ${ITEM_KEYS.join(', ')}`);
          obj(it.object, `${w}.object`);
          pt(it.at, `${w}.at`);
          size(it.size, `${w}.size`);
          if (it.alpha != null && !(num(it.alpha) && it.alpha >= 0 && it.alpha <= 1)) out.push(`${w}.alpha: 0…1 — got ${show(it.alpha)}`);
        });
    }
    if (p.draw != null && typeof p.draw !== 'function') out.push(`${where}.draw: a function draw(ctx, S, plane) that paints in frame coordinates — got ${show(p.draw)}`);
    if (p.block != null) {
      if (level === 'video') out.push(`${where}.block: a block lives on a scene's clock — put this plane on the scene (scenes[n].planes), or show a track with a block (tracks: [{ id, block }], then track: 'id')`);
      else if (!isObj(p.block) || typeof p.block.type !== 'string') out.push(`${where}.block: { type: 'figure', … } — got ${show(p.block)}`);
    }
    if (p.track != null) {
      const tracks = Array.isArray(video.tracks) ? video.tracks.filter(isObj) : [],
        t = tracks.find(x => x.id === p.track);
      if (!t) out.push(`${where}.track: no track ${show(p.track)}${typeof p.track === 'string' ? near(p.track, tracks.map(x => String(x.id))) : ''} — ${tracks.length ? `this video has ${tracks.map(x => `'${x.id}'`).join(', ')}` : 'this video has no tracks: add one (tracks: [{ id, object, keys }])'}`);
      else {
        if (t.layer === 'hud') out.push(`${where}.track: '${p.track}' is a hud track (screen-fixed, never in the world) — a plane shows an under or over track`);
        if (t.depth != null && t.depth !== 1) out.push(`${where}.track: the plane's depth places track '${p.track}' — leave depth out of the track (it is ${show(t.depth)})`);
      }
    }
    if (p.id != null && TARGETS[p.id]) out.push(`${where}.id: '${p.id}' is a focus word already (${Object.keys(TARGETS).join(' ')}) — call the plane something else, such as '${p.id}-trees'`);
    else if (p.id != null && !(typeof p.id === 'string' && /^[A-Za-z][\w-]*$/.test(p.id)))
      out.push(`${where}.id: a name — a letter, then letters, digits, '-' or '_' (id: 'hills') — got ${show(p.id)}`);
    if (p.alpha != null && !(num(p.alpha) && p.alpha >= 0 && p.alpha <= 1)) out.push(`${where}.alpha: 0…1 — got ${show(p.alpha)}`);
    if (p.fade != null && !(num(p.fade) && p.fade >= 0 && p.fade <= 5)) out.push(`${where}.fade: seconds it takes to come and go, 0…5 — got ${show(p.fade)}`);
    if (p.blur != null && p.blur !== 'auto' && p.blur !== false && !(num(p.blur) && p.blur >= 0 && p.blur <= BLUR_MAX))
      out.push(`${where}.blur: 'auto' (the lens decides), a radius in px 0…${BLUR_MAX}, or false (always sharp) — got ${show(p.blur)}`);
    if (p.flip != null && typeof p.flip !== 'boolean') out.push(`${where}.flip: true or false — got ${show(p.flip)}`);
    for (const k of ['from', 'to'])
      if (p[k] != null && typeof p[k] !== 'string' && !num(p[k])) out.push(`${where}.${k}: ${level === 'video' ? "global seconds or '3:@word'" : "seconds or '@word'"} — got ${show(p[k])}`);
  }
  function checkTime(v, i, where, env, out) {
    try {
      if (i == null) env.timeAt(v);
      else env.timeOf(i, v);
    } catch (e) {
      out.push(`${where}: ${String(e.message).replace(/^scene \d+: /, '')}`);
    }
  }
  function checkLens(l, where, out) {
    if (!isObj(l)) return out.push(`${where}: { focus, aperture, bokeh, haze, vignette, grain } — got ${show(l)}`);
    for (const k of Object.keys(l)) if (!LENS_KEYS.includes(k)) out.push(`${where}: unknown key '${k}'${near(k, LENS_KEYS)} — a lens takes ${LENS_KEYS.join(', ')}`);
    if (l.aperture != null && !(num(l.aperture) && l.aperture >= 0 && l.aperture <= 1)) out.push(`${where}.aperture: 0 (everything sharp) … 1 (a shallow depth of field) — got ${show(l.aperture)}`);
    if (l.bokeh != null && l.bokeh !== false && !BOKEH.includes(l.bokeh)) out.push(`${where}.bokeh: 'disc', 'hex' or false — got ${show(l.bokeh)}`);
    if (l.haze != null) {
      if (!isObj(l.haze)) out.push(`${where}.haze: { color: '#cfe3f0', amount: 0.5 } — got ${show(l.haze)}`);
      else {
        for (const k of Object.keys(l.haze)) if (!HAZE_KEYS.includes(k)) out.push(`${where}.haze: unknown key '${k}' — it takes color, amount`);
        if (l.haze.amount != null && !(num(l.haze.amount) && l.haze.amount >= 0 && l.haze.amount <= 1)) out.push(`${where}.haze.amount: 0…1 (how far the farthest plane is tinted) — got ${show(l.haze.amount)}`);
        if (l.haze.color != null && !(typeof l.haze.color === 'string' && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(l.haze.color))) out.push(`${where}.haze.color: a hex colour such as '#cfe3f0' — got ${show(l.haze.color)}`);
      }
    }
    for (const k of ['vignette', 'grain'])
      if (l[k] != null && l[k] !== false && !(num(l[k]) && l[k] >= 0 && l[k] <= 1)) out.push(`${where}.${k}: 0…1${k === 'grain' ? ' or false' : ''} — got ${show(l[k])}`);
  }
  /** Whether focus target t names something scene i has: [problem] or []. */
  function targetProblem(t, ids, where) {
    if (num(t)) return t >= 0 && t <= DEPTH_MAX ? [] : [`${where}: a depth 0…${DEPTH_MAX} — got ${show(t)}`];
    if (typeof t !== 'string') return [`${where}: a depth (1 is the content), 'figure', 'near', 'far' or a plane's id — got ${show(t)}`];
    if (TARGETS[t] || ids.includes(t)) return [];
    const names = Object.keys(TARGETS).concat(ids);
    return [`${where}: no plane '${t}'${near(t, names)} — focus on a depth (1 is the content), ${Object.keys(TARGETS).map(x => `'${x}'`).join(', ')}${ids.length ? ` or a plane of this scene: ${ids.map(x => `'${x}'`).join(', ')}` : ' (give a plane an id to focus on it)'}`];
  }

  function validate(video, env) {
    const out = [],
      scenes = Array.isArray(video && video.scenes) ? video.scenes : [],
      st = env && env.style && env.style.id,
      loop = env && env.meta && env.meta.loop === 'on';
    if (video.planes != null) {
      if (video.planes === false) out.push("planes: false turns the video's planes off on a scene — at video level leave planes out");
      else if (!Array.isArray(video.planes)) out.push(`planes: a list of { depth, object | objects | draw | track, … } — got ${show(video.planes)}`);
      else
        video.planes.forEach((p, n) => {
          checkPlane(p, `planes[${n}]`, 'video', video, out);
          if (isObj(p)) for (const k of ['from', 'to']) if (p[k] != null && (typeof p[k] === 'string' || num(p[k]))) checkTime(p[k], null, `planes[${n}].${k}`, env, out);
        });
    }
    if (video.lens != null) {
      if (video.lens === false) out.push("lens: false turns the video's lens off on a scene — at video level leave lens out");
      else checkLens(video.lens, 'lens', out);
    }
    scenes.forEach((sc, i) => {
      if (!isObj(sc)) return;
      const w = `scene ${i + 1}: planes`;
      if (sc.planes != null && sc.planes !== false) {
        if (!Array.isArray(sc.planes)) out.push(`${w}: a list of { depth, object | objects | draw | block | track, … } (false turns the video's planes off here) — got ${show(sc.planes)}`);
        else
          sc.planes.forEach((p, n) => {
            checkPlane(p, `${w}[${n}]`, 'scene', video, out);
            if (isObj(p)) for (const k of ['from', 'to']) if (p[k] != null && (typeof p[k] === 'string' || num(p[k]))) checkTime(p[k], i, `${w}[${n}].${k}`, env, out);
            if (isObj(p) && isObj(p.block) && typeof p.block.type === 'string' && R.blocks && R.blocks.validate) {
              const probe = { scenes: scenes.map((s, k) => (k === i ? { say: s.say, blocks: [p.block] } : null)) };
              for (const msg of R.blocks.validate(probe)) out.push(`${w}[${n}].block: ${String(msg).replace(/^scene \d+(?: block \d+)?:?\s*/, '')}`);
            }
          });
      }
      if (sc.lens != null && sc.lens !== false) checkLens(sc.lens, `scene ${i + 1}: lens`, out);
    });
    // per scene: ids, focus targets and racks, the clashes
    scenes.forEach((sc, i) => {
      if (!isObj(sc)) return;
      const { planes, lens } = specOf(video, i),
        ids = planes.map(e => e.spec.id).filter(x => typeof x === 'string'),
        dup = ids.find((x, n) => ids.indexOf(x) !== n),
        rows = cameraFocus(video, i),
        any = planes.length || lens;
      if (dup) out.push(`scene ${i + 1}: two planes are called '${dup}' — a plane's id names one plane`);
      if (lens && lens.spec.focus != null) {
        const f = lens.spec.focus,
          w = lens.level === 'video' ? 'lens.focus' : `scene ${i + 1}: lens.focus`,
          tail = lens.level === 'video' ? ` (in scene ${i + 1})` : '';
        if (Array.isArray(f)) {
          if (!f.length) out.push(`${w}: a rack focus is [[time, target, ease], …] — got []`);
          f.forEach((row, n) => {
            if (!Array.isArray(row) || row.length < 2 || row.length > 3) return out.push(`${w}[${n}]: [time, target, ease] — got ${show(row)}`);
            for (const m of targetProblem(row[1], ids, `${w}[${n}]`)) out.push(m + tail);
            if (row[2] != null && !(typeof row[2] === 'string' && R.ease[row[2]] && row[2] !== 'spring')) out.push(`${w}[${n}]: unknown ease ${show(row[2])} — use one of ${Object.keys(R.ease).filter(e => e !== 'spring').join(' ')}`);
            if (typeof row[0] === 'string' || num(row[0])) checkTime(row[0], lens.level === 'video' ? null : i, `${w}[${n}]`, env, out);
            else out.push(`${w}[${n}]: the first cell is the key's time — got ${show(row[0])}`);
          });
          if (rows.length) out.push(`scene ${i + 1}: the focus racks twice — in ${w} and in the camera's keys: keep one (a camera key's focus, or lens.focus as a track)`);
          if (loop && lens.level === 'video' && f.length > 1 && JSON.stringify(f[0][1]) !== JSON.stringify(f[f.length - 1][1]))
            out.push(`${w}: a //@loop on video's rack focus must end where it starts (${show(f[0][1])}) — add a last key [${show('@end')}, ${show(f[0][1])}] so the seam does not jump`);
        } else for (const m of targetProblem(f, ids, w)) out.push(m + tail);
      }
      rows.forEach(({ row, level }) => {
        const w = level === 'video' ? 'camera' : `scene ${i + 1}: camera`,
          n = (level === 'video' ? (Array.isArray(video.camera) ? video.camera : video.camera.keys) : Array.isArray(sc.camera) ? sc.camera : sc.camera.keys).indexOf(row);
        if (!lens) out.push(`${w}[${n}].focus: racks the lens's focus, and ${level === 'video' ? `scene ${i + 1}` : 'this scene'} has no lens — give it one (lens: { aperture: 0.5 }), or leave focus out`);
        else for (const m of targetProblem(row[1].focus, ids, `${w}[${n}].focus`)) out.push(m + (level === 'video' ? ` (in scene ${i + 1})` : ''));
      });
      if (!any) return;
      if (isObj(sc.droste) || (sc.droste !== false && isObj(video.droste)))
        out.push(`scene ${i + 1}: a droste and ${planes.length ? 'planes' : 'a lens'} both paint this scene's world — keep one (droste: false on this scene, or leave the ${planes.length ? 'planes' : 'lens'} out)`);
    });
    if (st && THREE_D[st] && scenes.some((sc, i) => isObj(sc) && (specOf(video, i).planes.length || specOf(video, i).lens)))
      out.push(`planes / lens: //@style ${st} is a 3D stage with a lens of its own (shot: '… rack focus on @word', camera.fstop) — use a 2D style for planes, or the realistic shot's focus`);
    return out;
  }

  // ══════════════════════════ registration ══════════════════════════════════
  const def = R.extend({
    id: 'multiplane',
    order: 18,
    about:
      "real depth — `planes: [{ depth: 0…3, object | objects | draw | block | track, at, size, blur }]` on a scene or the video move with the camera by their depth (travel × depth, zoom^depth), sorted far to near; `lens: { focus, aperture, bokeh, haze, vignette, grain }` blurs each plane by |depth − focus| × aperture (a rack focus as a track or a camera key's focus), opens its highlights into bokeh and tints far planes; text stays sharp",
    keys: { scene: ['planes', 'lens'], video: ['planes', 'lens'] },
    catalog: [
      {
        title: 'Planes (`planes: [ … ]` on a scene, or next to `scenes` with global times)',
        columns: ['key', 'default', 'what it does'],
        rows: [
          ['depth', 'required', '0 (infinity) … 1 (the content: the scene itself is plane 1) … 3 (close foreground); under a camera it travels × depth and zooms ^depth (the style\'s background is the farthest plane, at bgParallax)'],
          ['object · objects · draw · block · track', 'one of them', "`object` a library name (a sprite, moved as a bitmap) · `objects` [{ object, at, size, flip, params, colors, alpha }, …] · `draw(ctx, S, plane)` in frame coordinates as authored · `block` { type, … } on the scene's clock (scene planes only) · `track` 'id': one of the video's tracks shown on this plane"],
          ['at, size', `the frame centre · ${SIZE}`, 'where an object stands (frame px, the camera at rest) and how large'],
          ['id', '—', "a name: the lens's focus and a camera key's focus can name it"],
          ['from, to, fade', `always · ${FADE} s`, "when it is there (scene-local on a scene, global at video level) and how long it takes to come and go"],
          ['blur', "'auto'", "'auto' (the lens decides) · px (fixed) · false (always sharp)"],
          ['alpha, flip, params, colors', '1 · false', 'as for S.obj'],
        ],
      },
      {
        title: 'The lens (`lens: { … }` on a scene, or next to `scenes`; a scene\'s own replaces the video\'s, `lens: false` turns it off)',
        columns: ['key', 'default', 'what it does'],
        rows: [
          ['focus', '1', `the depth in focus: a number, 'figure' (1), 'near', 'far', a plane's id — or a rack focus [[time, target, ease], …] (a camera key's \`focus\` racks it too)`],
          ['aperture', String(APERTURE), `0…1: a plane blurs by |depth − focus| × aperture × ${BLUR_PER_DEPTH} px (at most ${BLUR_MAX}); 0 keeps everything sharp`],
          ['bokeh', "'disc'", "'disc' · 'hex' · false: a blurred plane's isolated highlights open into shapes the size of its blur"],
          ['haze', '—', '{ color (the page colour), amount 0…1 }: a plane at depth d < 1 is tinted toward the colour by amount × (1 − d) — aerial perspective'],
          ['vignette', '0', '0…1: darker corners'],
          ['grain', 'false', '0…1: film grain (every pixel moves: the encoder pays for it)'],
        ],
      },
      {
        title: 'How a style\'s planes read out of focus (`style.planes = { blur }` wins over this table; any other style: blur)',
        columns: ['style', 'blur', 'what it does'],
        rows: Object.keys(STYLE_BLUR)
          .sort()
          .map(k => [k, STYLE_BLUR[k], `paper layers: every plane stays sharp and casts a cut-out shadow ${SHADOW_PX} + |depth − focus| × aperture × ${SHADOW_PER} px down-right on what lies behind it`]),
      },
    ],
    boot(env) {
      PER.length = 0;
      nTexts = 0;
      holding = 0;
      const video = env.video || {};
      let grainy = [];
      for (let i = 0; i < env.SCENES; i++) {
        const { planes, lens } = specOf(video, i),
          L = lensActive(lens) ? lensOf(lens) : null,
          list = entries(planes),
          tr = traitsOf(env.style),
          bg = isObj(video.scenes[i]) && isObj(video.scenes[i].camera) && num(video.scenes[i].camera.bgParallax) ? video.scenes[i].camera.bgParallax : tr.parallax,
          rows = cameraFocus(video, i);
        const P = {
          planes: list,
          lens: L,
          on: list.length > 0 || !!L,
          tracks: new Set(list.filter(e => e.kind === 'track').map(e => e.spec.track)),
          focusRows: L ? (L.rack ? L.rack.map(row => ({ row, level: L.level })) : rows.map(({ row, level }) => ({ row: [row[0], row[1].focus, row[2]], level }))) : [],
          target: targetFn(list, bg),
          keys: null,
          levels: [],
        };
        PER.push(P);
        if (L && L.grain > 0) grainy.push(i + 1);
      }
      ready = true;
      if (grainy.length && root.console)
        root.console.warn(`multiplane: the lens's grain in scene${grainy.length > 1 ? 's' : ''} ${grainy.join(', ')} moves every pixel on every frame — the encoder pays for the whole picture (the cost estimate measures it); leave grain out for a light file`);
    },
    world(ctx, S, local, draw) {
      const P = ready ? PER[S.i] : null;
      if (!P || !P.on) return false; // nothing here: the camera, or the engine, paints the scene exactly as before
      paint(ctx, S, local, draw, P);
    },
    validate,
    /** record.py's scene cache: a video-level plane or lens is in the video's keys already; a plane's track is the video's. */
    fingerprint(i) {
      const v = R._video;
      if (!v || !PER[i] || !PER[i].tracks.size) return '';
      return `|multiplane-tracks:${JSON.stringify(v.tracks, (k, x) => (typeof x === 'function' ? String(x) : x))}`;
    },
  });
  const api = {
    radius,
    haze: hazeOf,
    shadow: shadowOf,
    matrix,
    boxRadius,
    chooseQ,
    blur,
    bokeh,
    focusAt,
    norm,
    specOf,
    validatePlanes: validate,
    BLUR_PER_DEPTH,
    BLUR_MAX,
    STYLE_BLUR,
    /** Whether scene i shows track `id` on one of its planes (modules/tracks.js then leaves it out of its own layer there). */
    claimed: (id, i) => !!(ready && PER[i] && PER[i].tracks.has(id)),
    /** The focus (a depth) of scene i at its local time — for tests and tools. */
    focus(i, local) {
      const P = PER[i],
        S = R.internals.scene(i);
      return P ? focusNow(P, S, local) : 1;
    },
  };
  for (const k of Object.keys(api)) if (!(k in def)) def[k] = api[k];
  R.multiplane = def;
})(typeof window !== 'undefined' ? window : globalThis);
