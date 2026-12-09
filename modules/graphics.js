/* modules/graphics.js — graphics in the world: pins tracked onto the set, the `into` cut, one-word captions */
/**
 * Stage 18 of PROGRAM.md: the 2D layer stops floating over the picture and starts living in it.
 *
 *   block: { type: 'pin', text: 'vocal folds', to: 'head', at: '@folds' }
 *       A plated label with a leader line (or an arrow) to a point of the shot. In a realistic video `to` is a 3D anchor
 *       — 'head', 'eye', 'hand', 'chest', … (Reel.real.ANCHORS), { subject: n, part, offset: [x, y, z] } or a point
 *       [x, y, z] in metres — projected through the shot's own camera on every frame (Reel.real.project), so the pin
 *       follows the push-in, the orbit and the operator's hands. In a 2D style `to` is a point [x, y] in frame px (the 2D
 *       camera carries it with the world). The label sits beside the point (`side`, `offset`) and stays inside its box.
 *   shot: { …, graphics: [{ type: 'waveform', at: 'front', from: '@voice' }] }   (styles/realistic.js)
 *       A ribbon of light in the air of the shot that moves with the narrator's voice.
 *   transition: { type: 'into', target: 'head' }
 *       The cut from a shot into a diagram: the outgoing camera flies at the target (realistic: a real dolly in the 3D
 *       shot, the lens racking with it; 2D: the picture zooms about the target), and the next scene opens out of that
 *       point through a growing iris, scaled up from it into place. A moving cut like match / morph (`moves`,
 *       `holdTitle`): the incoming labels travel with their picture, the QA judges them where they are.
 *   captionStyle: 'word'      (or 'phrase'; { mode, size, upper, color, highlight, outline, plate, mark, scale, y })
 *       One word at a time, big and centred, a *starred* word in the highlight, a pop on each (engine.js drawWordCaption).
 *
 * Everything is a pure function of time; nothing changes for a video that uses none of these keys.
 */
(function (root) {
  'use strict';
  const R = root.Reel;
  const W = R.W,
    H = R.H,
    quote = v => JSON.stringify(v),
    clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v),
    smooth = (a, b, x) => {
      const t = clamp01((x - a) / (b - a));
      return t * t * (3 - 2 * t);
    },
    num = v => typeof v === 'number' && isFinite(v);

  // ── did you mean ─────────────────────────────────────────────────────────
  function lev(a, b) {
    let row = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let x = 1; x <= a.length; x++) {
      const next = [x];
      for (let y = 1; y <= b.length; y++) next[y] = Math.min(row[y] + 1, next[y - 1] + 1, row[y - 1] + (a[x - 1] === b[y - 1] ? 0 : 1));
      row = next;
    }
    return row[b.length];
  }
  function near(word, list) {
    const w = String(word).toLowerCase();
    let best = null,
      bd = Infinity;
    for (const c of list) {
      const d = lev(w, String(c).toLowerCase());
      if (d < bd) ((bd = d), (best = c));
    }
    return best && bd <= Math.max(1, Math.floor(String(best).length / 2)) ? ` — did you mean ${quote(best)}?` : '';
  }

  // ══════════════════════════ the vocabulary ════════════════════════════════
  /** The 3D anchors of a realistic shot (styles/realistic.js anchorPoint reads them; the catalog prints them). */
  const ANCHORS = {
    subject: 'the subject’s point of interest (its focus: a person’s upper chest, an animal’s head)',
    head: 'the head (a person’s face; an animal’s head)',
    face: 'the same as head',
    eye: 'the eye nearest the lens',
    eyes: 'between the two eyes',
    hand: 'the subject’s right hand (the middle knuckle)',
    'right hand': 'the subject’s right hand',
    'left hand': 'the subject’s left hand',
    chest: 'the chest (the spine under the collarbones)',
    hips: 'the hips',
    feet: 'the ground under the subject',
    waveform: 'the middle of the shot’s first waveform (shot.graphics)',
  };
  /** The keys of a waveform in the shot (styles/realistic.js builds and checks it). */
  const WAVEFORM = {
    at: "where it hangs: 'front' (default: before the lead subject's chest, toward the lens), 'beside', 'above', or [x, y, z] in metres",
    width: 'metres across (default 0.6)',
    height: 'metres from crest to trough at full voice (default 0.22)',
    color: "its light (default '#7fdcff')",
    glow: 'how bright, 0…4 (default 1.6): its core blooms and haloes in the lens',
    light: 'how much it lights the haze and what is near, 0…2 (default 1; a set’s practical lamp or a glowing subject wins)',
    from: 'when it appears (a time or a word anchor; default: there from the first frame)',
    to: 'when it fades away (default: the scene’s end)',
    turn: 'degrees it turns about the vertical (default: square to the lens)',
    audio: "what it listens to: 'voice' (the narration's measured level; without audio, its words' timings)",
  };

  // ══════════════════════════ the pin ═══════════════════════════════════════
  const PIN_KEYS = ['type', 'text', 'note', 'to', 'side', 'offset', 'arrow', 'color', 'size', 'plate', 'at', 'land', 'enter', 'slot', 'box', 'title', 'pulse'];
  const SIDES = ['auto', 'left', 'right', 'above', 'below', 'above-left', 'above-right', 'below-left', 'below-right'];
  const is2D = to => Array.isArray(to) && to.length === 2 && to.every(num);
  const realOn = () => !!(R.real && typeof R.real.project === 'function');

  /** Where the pin points at scene time t, in frame px: { x, y, front, inside }. */
  function pointAt(S, spec, t) {
    if (is2D(spec.to)) return { x: spec.to[0], y: spec.to[1], front: true, inside: true };
    if (!realOn()) throw new Error(`scene ${S.i + 1}: the pin points at ${quote(spec.to)}, a point of a realistic shot — this video's style draws none (give a point [x, y] in frame px)`);
    return R.real.project(spec.to == null ? 'subject' : spec.to, S.i, t);
  }
  const sideCache = new WeakMap(); // spec → { key, side }
  /**
   * Which side of the point the label sits on: as written, or — 'auto' — read once off the point where the pin lands
   * (toward the wider half of the frame, above unless that leaves no room), so it never flips while the camera moves.
   */
  function sideOf(S, spec, box, T, lw, lh) {
    const key = S.i + '|' + box.x + '|' + box.y + '|' + box.w + '|' + box.h;
    const c = sideCache.get(spec);
    if (c && c.key === key) return c.side;
    let side = spec.side || 'auto';
    if (side === 'auto') {
      const tRef = Math.max(0, Math.min(S.dur, T > -Infinity ? T + 0.5 : 0)),
        p = pointAt(S, spec, tRef),
        horiz = p.x < W / 2 ? 'right' : 'left',
        roomAbove = p.y - box.y,
        roomBelow = box.y + box.h - p.y;
      side = (roomAbove >= lh + 120 || roomAbove >= roomBelow ? 'above-' : 'below-') + horiz;
      void lw;
    }
    sideCache.set(spec, { key, side });
    return side;
  }
  /** The label's centre for a point p: beside it on its side, offset, kept inside the box. */
  function labelAt(p, side, spec, box, lw, lh) {
    let dx, dy;
    if (Array.isArray(spec.offset)) [dx, dy] = spec.offset;
    else {
      const h = /left/.test(side) ? -1 : /right/.test(side) ? 1 : 0,
        v = /above/.test(side) ? -1 : /below/.test(side) ? 1 : 0;
      dx = h * (lw / 2 + 90);
      dy = v * (lh / 2 + (h ? 110 : 150));
    }
    const x = Math.min(box.x + box.w - lw / 2, Math.max(box.x + lw / 2, p.x + dx)),
      y = Math.min(box.y + box.h - lh / 2, Math.max(box.y + lh / 2, p.y + dy));
    return [x, y];
  }
  /** Where a line from the box's centre toward (px, py) leaves the box (grown by g px). */
  function edge(b, px, py, g) {
    const cx = b.x + b.w / 2,
      cy = b.y + b.h / 2,
      dx = px - cx,
      dy = py - cy,
      hw = b.w / 2 + g,
      hh = b.h / 2 + g;
    if (!dx && !dy) return [cx, cy];
    const s = Math.min(dx ? hw / Math.abs(dx) : Infinity, dy ? hh / Math.abs(dy) : Infinity);
    return s >= 1 ? [px, py] : [cx + dx * s, cy + dy * s];
  }
  /** Draw a pin (blocks.js 'pin' → here). T: its start (scene-local; −∞ when it is there from the first frame). */
  function drawPin(ctx, S, spec, box, T) {
    const B = R.blocks,
      size = spec.size || 52,
      kDot = B.pop(S, T, 0.35),
      kLine = B.pop(S, T + 0.12, 0.45),
      kLab = B.pop(S, T + 0.3, 0.55),
      col = spec.color != null ? B.color(S, spec.color) : B.color(S, 'accent'),
      plate = spec.plate !== false,
      o = { size, maxWidth: Math.min(box.w, 620), maxLines: 2, plate, box, block: 'pin', accent: col },
      on = { size: Math.round(size * 0.72), font: 'body', maxWidth: Math.min(box.w, 620), maxLines: 2, plate, box, block: 'pin' };
    if (kDot <= 0 && kLab <= 0) return;
    // a pin lets go of a point that leaves the frame (over 160 px), and of its scene once that has ended (an outgoing
    // scene runs on under a cut: the `into` cut flies past the point)
    const p = pointAt(S, spec, S.t),
      out = Math.max(0, -p.x, p.x - S.W, -p.y, p.y - S.H),
      fade = p.front ? clamp01(1 - out / 160) * (S.t > S.dur ? clamp01(1 - (S.t - S.dur) / 0.35) : 1) : 0;
    if (fade <= 0) return;
    ctx.save();
    ctx.globalAlpha *= fade;
    drawPinAt(ctx, S, spec, box, T, p, { B, size, kDot, kLine, kLab, col, o, on });
    ctx.restore();
  }
  function drawPinAt(ctx, S, spec, box, T, p, { B, kDot, kLine, kLab, col, o, on }) {
    const m1 = B.text(ctx, S, spec.text, 0, 0, Object.assign({}, o, { k: 0 })), // measured, not drawn
      m2 = spec.note ? B.text(ctx, S, spec.note, 0, 0, Object.assign({}, on, { k: 0 })) : { w: 0, h: 0 },
      gap = spec.note ? 10 : 0,
      lw = Math.max(m1.w, m2.w),
      lh = m1.h + gap + m2.h,
      side = sideOf(S, spec, box, T, lw, lh),
      [lx, ly] = labelAt(p, side, spec, box, lw, lh),
      lb = { x: lx - lw / 2, y: ly - lh / 2, w: lw, h: lh };
    // the leader: from the label's edge to the point, drawn out from the point; a ring (or an arrow head) on the point
    if (p.front && kDot > 0) {
      const [ex, ey] = edge(lb, p.x, p.y, 8),
        ang = Math.atan2(p.y - ey, p.x - ex),
        r = 11,
        dl = Math.hypot(p.x - ex, p.y - ey),
        end = spec.arrow ? 0 : r + 5,
        k = kLine;
      ctx.save();
      ctx.lineCap = 'round';
      if (dl > end + 4 && k > 0) {
        const sx = p.x - Math.cos(ang) * end,
          sy = p.y - Math.sin(ang) * end,
          fx = sx + (ex - sx) * k,
          fy = sy + (ey - sy) * k;
        ctx.strokeStyle = 'rgba(0,0,0,.45)';
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(fx, fy);
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 4;
        ctx.stroke();
      }
      if (spec.arrow) {
        const hl = 30 * kDot;
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = 'rgba(0,0,0,.45)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - Math.cos(ang - 0.42) * hl, p.y - Math.sin(ang - 0.42) * hl);
        ctx.lineTo(p.x - Math.cos(ang + 0.42) * hl, p.y - Math.sin(ang + 0.42) * hl);
        ctx.closePath();
        ctx.stroke();
        ctx.fill();
      } else {
        const breathe = 1 + 0.5 * clamp01((S.t - T - 0.6) / 0.6) * (0.5 + 0.5 * Math.sin(S.t * 3.2)), // a slow pulse once it has landed
          rr = r * (kDot < 1 ? R.ease.outBack(kDot) : 1);
        ctx.globalAlpha *= 0.35 * clamp01(kDot);
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(p.x, p.y, rr * 1.9 * breathe, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha /= 0.35;
        ctx.beginPath();
        ctx.arc(p.x, p.y, rr, 0, Math.PI * 2);
        ctx.fillStyle = col;
        ctx.fill();
        ctx.lineWidth = 3.5;
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();
      }
      ctx.restore();
    }
    if (kLab > 0) {
      B.text(ctx, S, spec.text, lx, lb.y + m1.h / 2, Object.assign({}, o, { k: kLab }));
      if (spec.note) B.text(ctx, S, spec.note, lx, lb.y + m1.h + gap + m2.h / 2, Object.assign({}, on, { k: B.pop(S, T + 0.5, 0.55) }));
    }
  }
  /** Build-time problems of one pin spec (blocks.js 'pin' check): the keys, the text, where it points. */
  function checkPin(spec, fail) {
    for (const k of Object.keys(spec)) if (!PIN_KEYS.includes(k)) fail(`unknown key '${k}'${near(k, PIN_KEYS)} (a pin takes ${PIN_KEYS.filter(x => x !== 'type').join(', ')})`);
    if (typeof spec.text !== 'string' || !spec.text.trim()) fail("needs `text`: the label (e.g. text: 'vocal folds')");
    if (spec.note != null && typeof spec.note !== 'string') fail(`note is a second, smaller line of text — got ${quote(spec.note)}`);
    if (spec.side != null && !SIDES.includes(spec.side)) fail(`side must be ${SIDES.join(', ')} — got ${quote(spec.side)}${near(spec.side, SIDES)}`);
    if (spec.offset != null && !is2D(spec.offset)) fail(`offset is where the label sits from the point, [dx, dy] in px — got ${quote(spec.offset)}`);
    if (spec.arrow != null && typeof spec.arrow !== 'boolean') fail(`arrow is true (an arrow head on the point) or false (a ring) — got ${quote(spec.arrow)}`);
    if (spec.plate != null && typeof spec.plate !== 'boolean') fail(`plate is true (the default: a dark chip behind the label) or false — got ${quote(spec.plate)}`);
    if (spec.size != null && !(num(spec.size) && spec.size >= 30 && spec.size <= 120)) fail(`size is the label's type size in px, 30–120 — got ${quote(spec.size)}`);
    const to = spec.to;
    if (to == null) return fail("needs `to`: where it points — a point [x, y] in frame px, or in a realistic video a 3D anchor ('head', 'hand', [x, y, z] …)");
    if (is2D(to)) return;
    if (!realOn())
      return fail(`to: ${quote(to)} names a point of a realistic shot, and this video's style draws none — give a point [x, y] in frame px (the 2D camera carries it with the world)`);
    const e = R.real.anchorProblem(to);
    if (e) fail(`to: ${e}`);
  }

  // ══════════════════════════ into the diagram ══════════════════════════════
  const INTO_KEYS = ['type', 'duration', 'ease', 'intro', 'target', 'to', 'stop', 'moves'];
  const camCore = () => (R.camera && R.camera.core) || null;
  const styleId = (i, local) => {
    const st = R.internals.styleOf(i, local);
    return st && st.id;
  };
  /** Where the outgoing picture's target is now, in frame px — and whether the 3D shot is flying at it (no 2D zoom then). */
  function fromPoint(env) {
    const tr = env.opts,
      o = env.from,
      So = R.internals.scene(o),
      local = So.dur + env.t,
      target = tr.target == null ? (realOn() && styleId(o, local) === 'realistic' ? 'head' : 'figure') : tr.target;
    if (realOn() && styleId(o, local) === 'realistic' && !is2D(target)) {
      const p = R.real.project(target, o, local);
      return { x: p.front ? p.x : W / 2, y: p.front ? p.y : H / 2, dolly: true };
    }
    const C = camCore(),
      key = o + '|' + quote(target);
    let b = FROM.get(key);
    if (!b) {
      if (!C) throw new Error(`scene ${env.i + 1}: transition into reads its target as a layout mark, and the camera module (modules/camera.js) is not in this build`);
      b = C.resolveTarget(target, R.marks(o, { raw: false }).filter(m => m.track == null), `scene ${env.i + 1}: transition into.target ${quote(target)} (scene ${o + 1} at its end)`);
      if (FROM.size > 64) FROM.clear();
      FROM.set(key, b);
    }
    return { x: b.x + b.w / 2, y: b.y + b.h / 2, dolly: false };
  }
  const FROM = new Map(),
    TO = new Map();
  /** The point of the incoming scene that opens out of the target: its `to` mark on its first frame (default: the stage's figure, else its middle). */
  function toPoint(env) {
    const tr = env.opts,
      key = env.i + '|' + quote(tr.to) + '|' + ((R.state && R.state.scale) || 1);
    let b = TO.get(key);
    if (!b) {
      const C = camCore(),
        marks = R.marks(env.i, { at: 0, raw: false }).filter(m => m.track == null);
      if (tr.to != null) {
        if (!C) throw new Error(`scene ${env.i + 1}: transition into.to reads a layout mark, and the camera module (modules/camera.js) is not in this build`);
        b = C.resolveTarget(tr.to, marks, `scene ${env.i + 1}: transition into.to ${quote(tr.to)} (on its first frame)`);
      } else {
        const figs = marks.filter(m => m.kind === 'figure' && m.w > 0 && m.h > 0);
        if (figs.length) {
          let x0 = Infinity,
            y0 = Infinity,
            x1 = -Infinity,
            y1 = -Infinity;
          for (const m of figs) ((x0 = Math.min(x0, m.x)), (y0 = Math.min(y0, m.y)), (x1 = Math.max(x1, m.x + m.w)), (y1 = Math.max(y1, m.y + m.h)));
          b = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
        } else {
          const st = R.ZONES.stage;
          b = { x: st.x, y: st.y, w: st.w, h: st.h };
        }
      }
      if (TO.size > 64) TO.clear();
      TO.set(key, b);
    }
    return [b.x + b.w / 2, b.y + b.h / 2];
  }
  /**
   * The cut into the diagram. k: the cut's eased progress. The outgoing picture (already on ctx) flies at its target —
   * the 3D shot by its own dolly (styles/realistic.js camState), a 2D picture zoomed about the target here — and the
   * incoming one opens out of that point: an iris that grows from it to the frame's far corner, the picture inside
   * scaled up from 0.2 about the point into place, a ring of light on the iris's edge.
   */
  function into(ctx, B, env) {
    if (env.from < 0) return R.transitions.dissolve(ctx, B, env);
    const k = clamp01(env.k),
      P0 = fromPoint(env);
    let P = [P0.x, P0.y];
    if (!P0.dolly) {
      // a flat picture: zoom it about the target, which drifts to the middle of the frame
      const A = env.outgoing(),
        z = 1 + 2.6 * Math.pow(k, 1.6),
        c = [P[0] + (W / 2 - P[0]) * smooth(0, 1, k), P[1] + (H / 2 - P[1]) * smooth(0, 1, k)];
      ctx.save();
      ctx.fillStyle = env.bg;
      ctx.fillRect(0, 0, W, H);
      ctx.transform(z, 0, 0, z, c[0] - z * P[0], c[1] - z * P[1]);
      ctx.drawImage(A, 0, 0, W, H);
      ctx.restore();
      P = c;
    }
    const b = toPoint(env),
      u = smooth(0.12, 0.96, k), // the iris
      g = 1 - Math.pow(1 - u, 3),
      s = 0.2 + 0.8 * g,
      c = [P[0] + (b[0] - P[0]) * smooth(0, 1, u), P[1] + (b[1] - P[1]) * smooth(0, 1, u)],
      M = [s, 0, 0, s, c[0] - s * b[0], c[1] - s * b[1]],
      far = Math.max(Math.hypot(c[0], c[1]), Math.hypot(W - c[0], c[1]), Math.hypot(c[0], H - c[1]), Math.hypot(W - c[0], H - c[1])),
      rad = Math.pow(u, 1.35) * far * 1.02;
    env.incoming = u; // engine.js: the incoming scene's held title fades in by it
    const L = env.layer(0);
    if (rad > 0.5) {
      L.save();
      L.beginPath();
      L.arc(c[0], c[1], rad, 0, Math.PI * 2);
      L.clip();
      L.transform(M[0], M[1], M[2], M[3], M[4], M[5]);
      L.drawImage(B, 0, 0, W, H);
      L.restore();
      ctx.save();
      if (env.frame) {
        ctx.beginPath();
        ctx.rect(env.frame, env.frame, W - 2 * env.frame, H - 2 * env.frame);
        ctx.clip();
      }
      ctx.drawImage(L.canvas, 0, 0, W, H);
      // the iris's edge: a ring of light that fades as it opens past the frame
      const ring = 1 - smooth(0.55, 1, u);
      if (ring > 0.01) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = ring;
        ctx.strokeStyle = (env.style && env.style.palette && env.style.palette.accent) || '#ffc46b';
        ctx.lineWidth = 6 + 18 * ring;
        ctx.shadowColor = ctx.strokeStyle;
        ctx.shadowBlur = 40;
        ctx.beginPath();
        ctx.arc(c[0], c[1], rad, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
    env.border();
    env.carry(M);
    env.reveal(L.canvas);
  }
  into.moves = true; // modules/tracks.js: hold the over tracks out of both pictures
  into.holdTitle = true; // engine.js: the incoming title is painted after the composite, unscaled
  into.sfx = { fx: 'whoosh', gain: 0.55, pitch: 0.6 }; // director.js: the cut's own sound
  if (R.transitions) R.transitions.into = into;

  // ══════════════════════════ captions ══════════════════════════════════════
  const CAPTION_MODES = ['word', 'phrase', 'chip'];
  const CAPTION_MARKS = ['underline', 'box', 'none'];
  const CAPTION_KEYS = ['mode', 'size', 'upper', 'color', 'highlight', 'outline', 'plate', 'chip', 'x', 'y', 'font', 'weight', 'pop', 'maxWidth', 'maxWords', 'maxChars', 'tail', 'radius', 'activeColor', 'wordColor', 'bottom', 'place', 'mark', 'scale'];
  /** `captionStyle: 'word'` is `{ mode: 'word' }`: folded before anything reads the video (the tension curve adds its pop to it). */
  const video = R.video;
  R.video = def => {
    if (def && typeof def.captionStyle === 'string' && CAPTION_MODES.includes(def.captionStyle)) def.captionStyle = { mode: def.captionStyle };
    return video(def);
  };

  // ══════════════════════════ the build's checks ═════════════════════════════
  const blocksOf = sc => (Array.isArray(sc.blocks) ? sc.blocks : sc.block ? [sc.block] : []);
  const shotOf = sc => {
    let d = sc && sc.shot;
    if (typeof d === 'string' && R.real && R.real.parse) d = R.real.parse(d).shot;
    return d && typeof d === 'object' ? d : null;
  };
  function validate(video, env) {
    const out = [],
      scenes = (video && video.scenes) || [],
      meta = (env && env.meta) || root.__PAGE_META__ || {},
      loop = meta.loop === 'on',
      realistic = meta.style === 'realistic';
    const cs = video && video.captionStyle;
    if (typeof cs === 'string') out.push(`video captionStyle: ${quote(cs)} — 'word' (one word at a time, the TikTok look), 'phrase' (two or three words at a time) or an object of caption options${near(cs, CAPTION_MODES)}`);
    else if (cs && typeof cs === 'object' && !Array.isArray(cs)) {
      if (cs.mode != null && !CAPTION_MODES.includes(cs.mode))
        out.push(`video captionStyle.mode: ${quote(cs.mode)} — 'word' (one word at a time), 'phrase' (two or three words at a time, the said one in the highlight) or 'chip' (a few words in a chip: the default)${near(cs.mode, CAPTION_MODES)}`);
      if (cs.mode === 'word' || cs.mode === 'phrase') {
        const what = cs.mode === 'word' ? 'one-word captions' : 'phrase captions';
        for (const k of Object.keys(cs)) if (!CAPTION_KEYS.includes(k)) out.push(`video captionStyle: unknown key '${k}'${near(k, CAPTION_KEYS)} (${what} take size, upper, color, highlight, outline, plate, mark, scale, pop, y)`);
        if (cs.size != null && !(num(cs.size) && cs.size >= 40 && cs.size <= 220)) out.push(`video captionStyle.size: the word's type size in px, 40–220 — got ${quote(cs.size)}`);
        if (cs.mark != null && !CAPTION_MARKS.includes(cs.mark)) out.push(`video captionStyle.mark: ${quote(cs.mark)} — how a *starred* word is marked: 'underline' (default), 'box' or 'none'${near(cs.mark, CAPTION_MARKS)}`);
        if (cs.scale != null && !(num(cs.scale) && cs.scale >= 1 && cs.scale <= 1.4)) out.push(`video captionStyle.scale: how much larger the word being said is set, 1 (not at all) … 1.4 — got ${quote(cs.scale)}`);
        if (cs.outline != null && !(num(cs.outline) && cs.outline >= 0 && cs.outline <= 0.4)) out.push(`video captionStyle.outline: the outline's width × the type size, 0…0.4 — got ${quote(cs.outline)}`);
        if (cs.maxWords != null && !(num(cs.maxWords) && cs.maxWords >= 1 && cs.maxWords <= 5)) out.push(`video captionStyle.maxWords: the most words in a group, 1–5 — got ${quote(cs.maxWords)}`);
      }
    }
    scenes.forEach((sc, i) => {
      if (!sc || typeof sc !== 'object') return;
      const pins = blocksOf(sc).filter(b => b && b.type === 'pin');
      if (pins.length && realistic && !shotOf(sc) && pins.some(b => !is2D(b.to)))
        out.push(`scene ${i + 1}: a pin points at a 3D anchor of the shot, and this scene has no \`shot\` — give it one (shot: 'man in the studio, medium') or point at [x, y]`);
      const tr = sc.transition;
      if (!tr || typeof tr !== 'object' || tr.type !== 'into') return;
      const where = `scene ${i + 1}: transition into`;
      for (const k of Object.keys(tr)) if (!INTO_KEYS.includes(k)) out.push(`${where} has no key ${quote(k)}${near(k, INTO_KEYS)} (into takes ${INTO_KEYS.filter(x => x !== 'moves').join(', ')})`);
      if (i === 0 && !loop) {
        out.push(`${where}: the cut flies from the scene before into this one, and scene 1 has none — use it on a later scene`);
        return;
      }
      const prev = scenes[i > 0 ? i - 1 : scenes.length - 1] || {},
        prevShot = realistic ? shotOf(prev) : null,
        C = camCore();
      if (tr.stop != null && !(num(tr.stop) && tr.stop > 0 && tr.stop <= 20)) out.push(`${where}.stop: how close the camera comes to the target, in metres (0…20) — got ${quote(tr.stop)}`);
      if (realistic && tr.target != null && !is2D(tr.target)) {
        const e = R.real && R.real.anchorProblem ? R.real.anchorProblem(tr.target) : '';
        if (e) out.push(`${where}.target: ${e}`);
      } else if (!realistic && tr.target != null && C && C.targetProblem) {
        const e = C.targetProblem(tr.target);
        if (e) out.push(`${where}.target: ${e}`);
      }
      if (realistic && !prevShot && (tr.target == null || !is2D(tr.target)))
        out.push(`${where}: the camera flies at ${quote(tr.target == null ? 'head' : tr.target)} in the shot of scene ${i}, and that scene has no \`shot\` — give it one, or aim at a point [x, y]`);
      if (realistic && prevShot && (tr.target == null || typeof tr.target === 'string') && prevShot.subject == null && !/^waveform$/.test(String(tr.target || '')))
        out.push(`${where}: the camera flies at ${quote(tr.target == null ? 'head' : tr.target)}, and the shot of scene ${i} has no subject — name one, or aim at a point [x, y, z]`);
      if (tr.to != null && C && C.targetProblem) {
        const e = C.targetProblem(tr.to);
        if (e) out.push(`${where}.to: ${e}`);
      }
    });
    return out;
  }

  const def = R.extend({
    id: 'graphics',
    order: 52,
    about:
      "graphics in the world — a `pin` block points a plated label at a 3D anchor of the realistic shot (head, eye, hand, [x, y, z]) projected through its camera on every frame (Reel.real.project), so it moves with the push-in and the operator's hands; `transition: { type: 'into', target: 'head' }` flies the outgoing shot at the target and opens the next scene's diagram out of it through an iris; `captionStyle: 'word'` sets one word at a time; the shot's `graphics: [{ type: 'waveform' }]` (styles/realistic.js) hangs a glowing waveform in the air that moves with the voice",
    keys: { scene: [], video: [], meta: ['style', 'loop'] },
    catalog: [
      {
        title: "Pin anchors (`block: { type: 'pin', text, to }` in a realistic video; `{ subject: n, part, offset: [x, y, z] }` for another subject or a nudge, a point `[x, y, z]` in metres; in a 2D style `to: [x, y]` in frame px)",
        columns: ['anchor', 'where'],
        rows: Object.entries(ANCHORS),
      },
      {
        title: "Graphics in the shot (`shot: { …, graphics: [{ type: 'waveform', … }] }`, //@style realistic; sentence: `a glowing waveform`)",
        columns: ['key', 'what it does'],
        rows: Object.entries(WAVEFORM),
      },
      {
        title: "Into the diagram (`transition: { type: 'into', target, to, stop, duration }` on the scene the cut leads into)",
        columns: ['key', 'what it does'],
        rows: [
          ['target', "what the outgoing camera flies at: a 3D anchor of a realistic shot (default 'head'; a pin's anchors), or a layout mark of a 2D scene ('figure' default, a label's words, { block: n }, [x, y])"],
          ['to', "the incoming scene's mark that opens out of it, read on its first frame (default: its figures, else the stage's middle)"],
          ['stop', 'metres short of the target the camera comes to rest (realistic; default: a head fills the frame)'],
          ['duration', 'seconds of the cut (default the style’s, at least 0.9 s is good); the outgoing scene runs on past its end while it plays'],
        ],
      },
      {
        title: "Big captions (`captionStyle: 'word'` — one word at a time — or `'phrase'` — two or three; `{ mode, … }` next to `scenes`; a style's own defaults: its `captionStyle.word`)",
        columns: ['key', 'what it does'],
        rows: [
          ['mode', "'word': the word being said, alone · 'phrase': a group of two or three words (never across a comma, a sentence end or a pause), the one being said in the highlight and a little larger · 'chip': the default chip of a few words"],
          ['size', 'the type size in px (default 118, a group 92; a long word shrinks to fit 840 px, a group takes two lines first)'],
          ['upper', 'true: in capitals'],
          ['color', "the words' colour (default white)"],
          ['highlight', "the colour of a *starred* word (one word at a time) or of the word being said (a group), and of the emphasis mark (default the style's caption highlight, else //@ui; lifted until it reads 4.5 : 1 on the outline)"],
          ['mark', "how a *starred* word is marked: 'underline' (default: a stroke drawn under it as it is said) · 'box' (a plate in the highlight behind it, the word in ink) · 'none'"],
          ['scale', 'a group: how much larger the word being said is set, 1…1.4 (default 1.12; 1: only its colour changes)'],
          ['pop', 'how hard each word or group pops in, 0…1.5 (default 1; the tension curve drives it)'],
          ['outline', 'the dark outline, × the size (default 0.16)'],
          ['plate', "true: the style's caption chip behind the words instead of the outline"],
          ['maxWords · maxChars', 'a group: at most this many words (3) and letters (16)'],
          ['y', 'the centre of the type (default: on the caption line, its bottom at y 1500)'],
        ],
      },
    ],
    validate,
    /** record.py's scene cache: a waveform moves with the voice, so the voice is part of what its pixels depend on. */
    fingerprint() {
      const v = R._video;
      if (!v || !(v.scenes || []).some(sc => /waveform/.test(JSON.stringify((sc && sc.shot) || '')))) return '';
      const voice = root.__VOICE__;
      let h = 2166136261;
      if (voice && voice.amp) for (const x of voice.amp) h = Math.imul(h ^ (x & 255), 16777619);
      return JSON.stringify(['graphics', (h >>> 0).toString(16)]);
    },
  });
  const api = { near, drawPin, checkPin, pointAt, labelAt, edge, into, PIN_KEYS, INTO_KEYS, CAPTION_KEYS, ANCHORS, WAVEFORM };
  for (const k of Object.keys(api)) if (!(k in def)) def[k] = api[k];
  R.graphics = def;
})(typeof window !== 'undefined' ? window : globalThis);
