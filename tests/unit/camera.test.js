/**
 * camera.test.js — the virtual camera (modules/camera.js) without a browser: the state maths (named-move endpoints, key
 * interpolation, 'continue' across a cut, shake), the background's cover, aiming at marks, and what validate() says.
 * The player side runs through Reel.camera.core.session(video, answers): the answers stand in for the page (the length
 * of each cut, a scene's marks, its style). The pixels are tests/browser/camera.py's job.
 * Run with `reely selftest camera` (or `node --test tests/unit/camera.test.js`).
 */
'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  load = require('./_load');

const META = { scenes: 3, sceneDuration: 6 }; // scenes at 0, 6, 12 s; the video is 18 s
const CUT = 0.9; // every cut in these sessions: scene i is on screen until STARTS[i + 1] + 0.9
const FIG = { kind: 'figure', x: 340, y: 600, w: 400, h: 400, scene: 0 },
  LABEL = { kind: 'text', text: 'tiny molecules', x: 300, y: 1100, w: 480, h: 80, scene: 0 },
  BLOCK = { kind: 'block', block: 'figure', x: 120, y: 540, w: 840, h: 790, scene: 0 };

/** A fresh engine with a camera session over `scenes` (and a video-level camera). */
function session(scenes, o = {}) {
  const R = load({ meta: Object.assign({}, META, o.meta) }),
    video = { titles: scenes.map(() => ''), scenes, camera: o.camera };
  R.camera.core.session(video, {
    ready: () => true,
    cut: () => (o.cut == null ? CUT : o.cut),
    marks: i => (o.marks ? o.marks(i) : [FIG, LABEL, BLOCK]),
    scene: i => ({ i, stage: R.ZONES.stage }),
    styleOf: () => ({ id: o.style || 'flat' }),
    meta: o.pageMeta,
  });
  return R;
}
const at = (R, T, i) => R.camera.core.at(T, i);
/** Where a world point lands on the screen under the content matrix of state st. */
function screen(R, st, x, y) {
  const m = R.camera.core.matrix(st, 1, [0, 0, 0, 0, 0, 0]);
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}
const close = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} — expected ${b} ± ${tol}`);

test('the module registers as the camera, order 20, and is Reel.camera', () => {
  const R = load();
  assert.equal(R.camera, R.ext('camera'));
  assert.equal(R.camera.order, 20);
  assert.ok(R.camera.about.length > 40);
  assert.deepEqual(load.plain(R.camera.keys.scene), ['camera']);
  assert.deepEqual(load.plain(Object.keys(R.camera.MOVES)), [
    'push-in',
    'pull-out',
    'drift',
    'orbit',
    'rise',
    'descend',
    'tilt-up',
    'static',
    'handheld',
    'whip',
    'settle',
  ]);
  const styleFiles = require('fs').readdirSync(require('path').join(__dirname, '..', '..', 'styles')).filter(f => /^[a-z0-9]+\.js$/.test(f)).map(f => f.slice(0, -3)).sort();
  assert.deepEqual(Object.keys(R.camera.STYLES).sort(), styleFiles, 'every style is classified (decorate: hud or world)');
});

test('a scene without a camera has none: the authored framing, and no rig at all', () => {
  // scene 1 here is a loop's (no hook): the hook gives a camera-less first scene of any other video a push-in (below)
  const R = session([{}, {}, {}], { pageMeta: { loop: 'on' } });
  assert.deepEqual(load.plain(at(R, 3)), { x: 540, y: 960, zoom: 1, rot: 0, sx: 0, sy: 0, sr: 0, shake: 0 });
  assert.equal(R.camera.core.background(3, 0), null, 'no rig: the world hook declines and the engine paints as before');
  assert.deepEqual(load.plain(at(session([{}, {}, {}]), 9)), { x: 540, y: 960, zoom: 1, rot: 0, sx: 0, sy: 0, sr: 0, shake: 0 }, 'scene 2 of any video');
});

test("the hook: scene 1's named move without an ease is moving on frame 0, a camera-less scene 1 takes a push-in, what is written is kept", () => {
  const speed = (R, T) => (at(R, T + 0.01, 0).zoom - at(R, T, 0).zoom) / 0.01;
  const R = session([{ camera: 'push-in' }, {}, {}]);
  assert.ok(speed(R, 0) > 0.01, `push-in on scene 1 is at speed on frame 0 (dzoom/dt ${speed(R, 0).toFixed(4)})`);
  assert.ok(speed(R, 0) > 3 * speed(R, 6.5), 'and settles as it goes (outSine)');
  close(at(R, 6 + CUT, 0).zoom, 1.08, 1e-9, 'it still lands on its amount');
  const io = session([{ camera: { move: 'push-in', ease: 'ioSine' } }, {}, {}]);
  assert.ok(speed(io, 0) < 1e-3, 'a written ease is kept: ioSine starts from rest');
  const none = session([{}, {}, {}]);
  assert.ok(speed(none, 0) > 0.01, 'a scene 1 with no camera takes the hook push-in');
  assert.ok(R.camera.fingerprint(1) !== '' && none.camera.fingerprint(1) !== '', "the hook's camera is in record.py's fingerprints");
  for (const [scenes, o, what] of [
    [[{}, {}, {}], { pageMeta: { loop: 'on' } }, 'a loop (its frame 0 is the wrap)'],
    [[{}, {}, {}], { camera: { move: 'drift' } }, 'a video-level camera'],
    [[{ droste: { frame: 'figure' } }, {}, {}], {}, 'a droste scene'],
    [[{ coverage: ['wide', 'close'] }, {}, {}], {}, 'coverage'],
    [[{}, {}, {}], { style: 'realistic' }, 'a 3D style'],
    [[{ camera: 'static' }, {}, {}], {}, 'static, as written'],
  ]) {
    const S = session(scenes, o);
    const v = Math.abs(at(S, 0.01, 0).zoom - at(S, 0, 0).zoom) / 0.01;
    if (o.camera) assert.ok(at(S, 0, 0).zoom >= 0, what);
    else assert.ok(v < 1e-6, `no hook camera with ${what} (dzoom/dt ${v})`);
  }
  const loop = session([{ camera: 'push-in' }, {}, {}], { pageMeta: { loop: 'on' } });
  assert.ok(speed(loop, 0) < 1e-3, "a loop's scene 1 keeps the move's own ease");
});

test('push-in: zoom 1 at the start, 1 + amount when the scene leaves the screen, about a fixed origin', () => {
  // the move's own ease written out: scene 1's hook would run an unwritten one outSine (the hook's test below)
  const R = session([{ camera: { move: 'push-in', ease: 'ioSine' } }, {}, {}]),
    leave = 6 + CUT,
    O = [540, 540 + 790 / 2]; // the middle of the stage
  close(at(R, 0, 0).zoom, 1, 1e-12, 'zoom at @start');
  close(at(R, leave, 0).zoom, 1.08, 1e-9, 'zoom when the next cut is over');
  close(at(R, 99, 0).zoom, 1.08, 1e-9, 'it holds after');
  const mid = at(R, leave / 2, 0);
  close(mid.zoom, Math.sqrt(1.08), 1e-9, 'halfway through an ioSine the zoom is the geometric mean (log-space: no apparent speed-up)');
  for (const T of [0, 1.7, 3.4, leave]) {
    const [x, y] = screen(R, at(R, T, 0), O[0], O[1]);
    close(x, O[0], 1e-6, `origin x on screen at ${T}`);
    close(y, O[1], 1e-6, `origin y on screen at ${T}`);
  }
  // origin: a target — the figure's centre stays put while the rest grows away from it
  const R2 = session([{ camera: { move: 'push-in', origin: 'figure', amount: 0.12, ease: 'ioSine' } }, {}, {}]);
  const [fx, fy] = screen(R2, at(R2, 5, 0), 540, 800);
  close(fx, 540, 1e-6, 'figure x');
  close(fy, 800, 1e-6, 'figure y');
  close(at(R2, leave, 0).zoom, 1.12, 1e-9, 'amount');
});

test('every named move starts and ends where its table says', () => {
  const cases = {
    'pull-out': [s => close(s.zoom, 1.1, 1e-9, 'pull-out starts close'), s => close(s.zoom, 1, 1e-9, 'pull-out ends on the framing')],
    drift: [
      s => close(s.x, 540 - 0.06 * 1080 * 0.5, 1e-6, 'drift: the camera starts left of centre…'),
      s => close(s.x, 540 + 0.06 * 1080 * 0.5, 1e-6, '…and travels right'),
    ],
    rise: [
      s => close(s.y, 960 + 0.05 * 1080 * 0.5, 1e-6, 'rise: the world starts high'),
      s => close(s.y, 960 - 0.05 * 1080 * 0.5, 1e-6, 'rise: …and sinks'),
    ],
    descend: [s => close(s.y, 960 - 0.05 * 1080 * 0.5, 1e-6, 'descend starts'), s => close(s.y, 960 + 0.05 * 1080 * 0.5, 1e-6, 'descend ends')],
    'tilt-up': [s => close(s.y, 960 + 0.1 * 1080, 1e-6, 'tilt-up starts low'), s => close(s.y, 960, 1e-6, 'tilt-up lands on the framing')],
    whip: [s => close(s.x, 540 - 0.5 * 1080, 1e-6, 'whip: the world starts half a frame to the right'), s => close(s.x, 540, 1e-6, 'whip lands')],
    settle: [s => close(s.zoom, 1.08, 1e-9, 'settle starts close'), s => close(s.zoom, 1, 2e-3, 'settle is at rest')],
    static: [s => assert.equal(s.zoom, 1), s => assert.equal(s.x, 540)],
    orbit: [s => close(s.rot, -1, 1e-9, 'orbit starts rolled one way'), s => close(s.rot, 1, 1e-9, '…and ends rolled the other')],
  };
  for (const [move, [first, last]] of Object.entries(cases)) {
    const R = session([{}, { camera: move }, {}]),
      span = R.camera.MOVES[move].span;
    first(at(R, 6, 1));
    last(at(R, span ? 6 + span : 12 + CUT, 1));
  }
  // tilt-up / whip / settle are gestures: they land at from + span and hold
  const R = session([{ camera: { move: 'whip', from: 2, dir: 'up', amount: 0.3 } }, {}, {}]);
  close(at(R, 1, 0).y, 960 + 0.3 * 1080, 1e-6, 'before from: the whip waits at its start');
  close(at(R, 2.55, 0).y, 960, 1e-9, 'it lands 0.55 s after from');
  const S = session([{ camera: 'settle' }, {}, {}]);
  let low = 9,
    tLow = 0;
  for (let t = 0; t <= 1.6; t += 0.01) {
    const z = at(S, t, 0).zoom;
    if (z < low) [low, tLow] = [z, t];
  }
  // one visible dip past the framing (a heavy camera, not a UI spring), near a third of the span, then at rest
  assert.ok(low < 0.99 && low > 0.975, `settle overshoots past the framing and comes back (lowest zoom ${low})`);
  assert.ok(tLow > 0.35 && tLow < 0.65, `the dip comes after a beat, not in a flick (at ${tLow.toFixed(2)} s)`);
  close(at(S, 1.6, 0).zoom, 1, 2e-3, 'at rest by the end of its span');
});

test('handheld: a seeded breathing that never repeats a frame by chance and stays small', () => {
  const a = session([{ camera: 'handheld' }, {}, {}]),
    b = session([{ camera: 'handheld' }, {}, {}]),
    c = session([{ camera: { move: 'handheld', seed: 7 } }, {}, {}]);
  let peak = 0,
    differs = 0,
    step = 0,
    prev = null;
  for (let t = 0; t < 6; t += 1 / 24) {
    const s = at(a, t, 0);
    assert.deepEqual(load.plain(s), load.plain(at(b, t, 0)), 'the same video breathes the same way every render');
    if (Math.abs(s.x - at(c, t, 0).x) > 0.5) differs++;
    peak = Math.max(peak, Math.abs(s.x - 540), Math.abs(s.y - 960));
    if (prev) step = Math.max(step, Math.hypot(s.x - prev.x, s.y - prev.y));
    prev = s;
  }
  assert.ok(peak > 2 && peak <= 0.008 * 1080 + 1e-9, `sway within amount × width (peak ${peak.toFixed(2)} px)`);
  assert.ok(step < 1.5, `low frequency: under 1.5 px between frames (got ${step.toFixed(2)})`);
  assert.ok(differs > 100, 'another seed, another sway');
});

test('keyframes: values at the keys, holds between, log-space zoom, the ease shapes the segment into its key', () => {
  const R = session([
    {
      camera: [
        ['@start', { x: 540, y: 960, zoom: 1 }],
        [2, { zoom: 2, rot: 4 }, 'linear'],
        [4, { x: 600 }, 'ioCubic'],
        [5, { look: 'figure' }],
        [5.5, { frame: 'tiny molecules', fill: 0.5 }],
      ],
    },
    {},
    {},
  ]);
  const s0 = at(R, 0, 0),
    s1 = at(R, 1, 0),
    s2 = at(R, 2, 0),
    s3 = at(R, 3, 0),
    s4 = at(R, 4, 0),
    s5 = at(R, 5, 0),
    s6 = at(R, 5.5, 0);
  assert.equal(s0.zoom, 1);
  close(s1.zoom, Math.SQRT2, 1e-12, 'linear in log space: half way from 1 to 2 is √2');
  close(s1.rot, 2, 1e-12, 'rot is linear');
  close(s2.zoom, 2, 1e-12, 'at a key: its value');
  close(s3.x, 570, 1e-9, 'ioCubic is at its midpoint half way');
  close(at(R, 2.5, 0).x, 540 + 60 * 0.0625, 1e-9, 'ioCubic at a quarter: 1/16 of the way');
  assert.equal(s3.zoom, 2, 'a key that leaves zoom out holds the zoom before it');
  assert.equal(s4.x, 600);
  assert.equal(s4.rot, 4, 'rot holds');
  assert.deepEqual([s5.x, s5.y], [540, 800], 'look: the centre of the figure mark');
  assert.deepEqual([s6.x, s6.y], [540, 1140], 'frame: the centre of the label…');
  close(s6.zoom, (0.5 * 1080) / 480, 1e-9, '…and the zoom that makes it fill half the frame width');
  assert.deepEqual(load.plain(at(R, 17, 0)), load.plain(at(R, 5.5, 0)), 'after the last key: held');
});

test("'continue': one curve over the cut — the same state in both scenes, velocity continuous, the speed kept", () => {
  const R = session([{ camera: { move: 'push-in', ease: 'ioSine' } }, { camera: 'continue' }, {}]),
    cut = 6,
    eps = 1e-3;
  for (const T of [5.5, 6, 6.4, 6.9])
    assert.deepEqual(load.plain(at(R, T, 0)), load.plain(at(R, T, 1)), `both scenes of the chain share the state at ${T}`);
  const a = at(R, cut - eps, 0),
    b = at(R, cut + eps, 1),
    v = (at(R, cut + 0.01, 1).zoom - at(R, cut - 0.01, 0).zoom) / 0.02; // the velocity at the cut
  assert.ok(v > 0.005, `the camera is still moving at the cut (dzoom/dt ${v.toFixed(4)})`);
  assert.ok(Math.abs(b.zoom - a.zoom) <= v * 2 * eps * 1.01, `zoom at cut−ε and cut+ε: ${a.zoom} → ${b.zoom} (≤ ${v * 2 * eps})`);
  const R0 = session([{ camera: { move: 'push-in', ease: 'ioSine' } }, {}, {}]);
  assert.ok(at(R, cut, 0).zoom < at(R0, cut, 0).zoom, 'the head scene no longer lands at its own end: it is half way through the gesture');
  const stretch = (12 + CUT) / (6 + CUT);
  close(at(R, 12 + CUT, 1).zoom, 1 + 0.08 * stretch, 1e-9, 'the amount grows with the span: the move keeps its speed');
  // without continue: a cut is a cut
  const R1 = session([{ camera: 'push-in' }, { camera: 'push-in' }, {}]);
  assert.ok(Math.abs(at(R1, 6.001, 1).zoom - at(R1, 5.999, 0).zoom) > 0.05, 'two separate moves jump at the cut');
  // a chain of three, and a shake of its own on a continuing scene
  const R3 = session([{ camera: 'drift' }, { camera: 'continue' }, { camera: { move: 'continue', shake: [[1, 0.5, 0.4]] } }]);
  assert.equal(at(R3, 13.2, 2).sx !== 0, true, "the continuing scene's own shake");
  assert.deepEqual(load.plain(at(R3, 13.2, 1)), load.plain(at(R3, 13.2, 2)), "…belongs to the one camera: scene 2's outgoing frames shake too");
});

test('shake: seeded, decaying to rest, bounded, identical every render', () => {
  const R = session([{ camera: { move: 'static', shake: [[2, 0.8, 0.5]] } }, {}, {}]),
    R2 = session([{ camera: { move: 'static', shake: [[2, 0.8, 0.5]] } }, {}, {}]),
    R3 = session([{ camera: { move: 'static', shake: [[2, 0.8, 0.5]], seed: 3 } }, {}, {}]);
  assert.deepEqual(load.plain(at(R, 1.99, 0)), load.plain(at(R, 0, 0)), 'nothing before it hits');
  assert.deepEqual(load.plain(at(R, 2.5, 0)), load.plain(at(R, 0, 0)), 'at rest when it has died away');
  let peak = 0,
    late = 0,
    other = 0;
  for (let t = 2; t < 2.5; t += 1 / 96) {
    const s = at(R, t, 0);
    assert.deepEqual(load.plain(s), load.plain(at(R2, t, 0)));
    peak = Math.max(peak, Math.hypot(s.sx, s.sy));
    if (t > 2.4) late = Math.max(late, Math.hypot(s.sx, s.sy));
    other = Math.max(other, Math.abs(s.sx - at(R3, t, 0).sx));
    assert.ok(s.shake <= 0.8 && s.shake >= 0);
    assert.ok(Math.abs(s.sr) <= 1.1 * 0.8 + 1e-9);
  }
  assert.ok(peak > 8 && peak <= 42 * 0.8 * Math.SQRT2, `a 0.8 shake moves the frame by tens of px (peak ${peak.toFixed(1)})`);
  assert.ok(late < peak * 0.1, `…and decays (last 0.1 s: ${late.toFixed(2)} px)`);
  assert.ok(other > 2, 'another seed shakes differently');
  // a video-level shake adds to every scene, also to one with its own camera
  const V = session([{ camera: 'push-in' }, {}, {}], { camera: { shake: [['1:1', 0.5, 0.6]] } });
  assert.notEqual(at(V, 1.2, 0).sx, 0);
  assert.equal(at(V, 6.2, 1).sx, 0);
});

test('the background is scaled just enough to cover the frame — under the most aggressive legal moves too', () => {
  const inside = (R, T, i, what) => {
    const bg = R.camera.core.background(T, i),
      [a, b, c, d, e, f] = bg.matrix,
      det = a * d - b * c;
    for (const [qx, qy] of [
      [0, 0],
      [1080, 0],
      [0, 1920],
      [1080, 1920],
    ]) {
      const x = (d * (qx - e) - c * (qy - f)) / det, // the frame corner, back in the picture
        y = (-b * (qx - e) + a * (qy - f)) / det;
      assert.ok(
        x >= -1e-6 && x <= 1080 + 1e-6 && y >= -1e-6 && y <= 1920 + 1e-6,
        `${what} at ${T.toFixed(2)}: the corner (${qx}, ${qy}) falls at (${x.toFixed(1)}, ${y.toFixed(1)}) in the picture — an edge shows`,
      );
    }
    return bg;
  };
  const wild = [
    ['@start', { zoom: 0.5, rot: -12, x: 100, y: 200 }],
    [2, { zoom: 4, rot: 30, x: 1000, y: 1800 }, 'linear'],
    [4, { zoom: 0.5, rot: -45, x: 0, y: 1920 }, 'outBack'],
  ];
  const R = session([
    {
      camera: {
        keys: wild,
        shake: [
          [1, 1, 3],
          [3, 1, 2],
        ],
      },
    },
    { camera: 'whip' },
    { camera: { move: 'orbit', amount: 0.3, bgParallax: 1 } },
  ]);
  for (let i = 0; i < 3; i++) for (let T = 6 * i; T <= 6 * i + 6 + CUT; T += 0.05) inside(R, T, i, `scene ${i + 1}`);
  const P = session(
    [
      {
        camera: [
          ['@start', { zoom: 0.6, x: 300 }],
          [5, { zoom: 3, rot: 10 }],
        ],
      },
      {},
      {},
    ],
    { style: 'pixel' },
  );
  for (let T = 0; T <= 6.9; T += 0.05) {
    const bg = inside(P, T, 0, 'pixel');
    assert.equal(bg.matrix[1], 0, 'pixel: the plate never rolls');
    close((bg.matrix[0] * 12) % 1, 0, 1e-9, 'pixel: every art pixel is a whole number of frame pixels');
    assert.ok(Number.isInteger(bg.matrix[4]) && Number.isInteger(bg.matrix[5]), 'pixel: whole-pixel steps');
  }
  // the cover holds for the whole scene (no breathing), and a still camera needs none
  const D = session([{ camera: 'drift' }, { camera: 'static' }, {}]);
  const c0 = D.camera.core.background(0.5, 0).cover;
  assert.ok(c0 > 1 && c0 < 1.05, `a drift needs a little cover (${c0})`);
  assert.equal(D.camera.core.background(4, 0).cover, c0, 'the same cover all scene long');
  assert.equal(D.camera.core.background(8, 1).cover, 1, 'static: none');
  assert.deepEqual(load.plain(D.camera.core.background(8, 1).matrix), [1, 0, 0, 1, 0, 0], 'static: the background exactly as authored');
  // a sheet with a border of its own (woodcut: 48 px): the picture inside the border covers the inside of the frame
  const F = session([{ camera: { keys: wild, shake: [[1, 1, 3]] } }, { camera: 'whip' }, {}], { style: 'woodcut' });
  for (let i = 0; i < 2; i++)
    for (let T = 6 * i; T <= 6 * i + 6 + CUT; T += 0.05) {
      const [a, b, c, d, e, f] = F.camera.core.background(T, i).matrix,
        det = a * d - b * c;
      for (const [qx, qy] of [
        [48, 48],
        [1032, 48],
        [48, 1872],
        [1032, 1872],
      ]) {
        const x = (d * (qx - e) - c * (qy - f)) / det,
          y = (-b * (qx - e) + a * (qy - f)) / det;
        assert.ok(
          x >= 48 - 1e-6 && x <= 1032 + 1e-6 && y >= 48 - 1e-6 && y <= 1872 + 1e-6,
          `woodcut scene ${i + 1} at ${T.toFixed(2)}: the inner corner (${qx}, ${qy}) falls at (${x.toFixed(1)}, ${y.toFixed(1)}) — the print's own margin shows inside its border`,
        );
      }
    }
});

test('aiming by meaning: kinds, label text, blocks, numbered marks, points — and a miss lists what is there', () => {
  const R = load(),
    { resolveTarget } = R.camera.core,
    two = [
      FIG,
      Object.assign({}, FIG, { x: 600, y: 600, w: 100, h: 100 }),
      LABEL,
      BLOCK,
      { kind: 'title', text: 'A title', x: 0, y: 200, w: 900, h: 100 },
    ];
  assert.deepEqual(load.plain(resolveTarget('figure', two, 'x')), { x: 340, y: 600, w: 400, h: 400 }, 'a kind: all marks of it (their union)');
  assert.equal(resolveTarget({ kind: 'figure', n: 2 }, two, 'x').x, 600);
  assert.equal(resolveTarget('Tiny Molecules', two, 'x'), LABEL, 'label text: case and *emphasis* do not count');
  assert.equal(resolveTarget('molecules', two, 'x'), LABEL, '…and a part of it is enough');
  assert.equal(resolveTarget({ block: 1 }, two, 'x'), BLOCK);
  assert.equal(resolveTarget({ block: 'figure' }, two, 'x'), BLOCK);
  assert.deepEqual(load.plain(resolveTarget([10, 20], two, 'x')), { x: 10, y: 20, w: 0, h: 0 });
  assert.throws(
    () => resolveTarget('A title', two, 'scene 2: camera[1].look'),
    /scene 2: camera\[1\]\.look: no mark .*figure ×2 · text ×1 · block ×1 · labels "tiny molecules" · blocks 1: figure/,
    'the title is HUD: never a target',
  );
  assert.throws(() => resolveTarget({ kind: 'figure', n: 3 }, two, 'x'), /no figure #3 \(2 found\)/);
});

test('validate: one line per problem, naming the scene and the key, with what to write instead', () => {
  const R = load({
      meta: {
        scenes: 3,
        sceneDuration: 6,
        narration: {
          scenes: [
            { duration: 6, words: [['Boom', 1, 1.3]] },
            { duration: 6, words: [] },
            { duration: 6, words: [] },
          ],
        },
      },
    }),
    fig = { type: 'figure', object: 'sun', label: 'the sun' },
    check = (scenes, extra) => load.plain(R.validate(Object.assign({ titles: scenes.map(() => ''), scenes }, extra))).filter(l => /camera/.test(l));
  assert.deepEqual(
    check([{ camera: 'push-in', block: fig }, { camera: 'continue' }, { camera: { move: 'static', shake: [['@boom', 0.5]] }, block: fig }]).length,
    1,
    'only the anchor scene 3 does not say',
  );
  const lines = check([
    { camera: 'push_in', block: fig },
    { camera: { move: 'drift', amout: 0.1, dir: 'north' }, block: fig },
    {
      camera: [
        [2, { zoom: 9 }],
        [1, { look: 'the moon' }],
        [3, { frame: [1, 2] }],
      ],
      block: fig,
    },
  ]).concat(
    check([
      {
        camera: [
          [2, { zoom: 2 }],
          [1, { look: 'the moon' }],
        ],
        block: fig,
      },
      {},
      {},
    ]),
  );
  const has = (re, what) =>
    assert.ok(
      lines.some(l => re.test(l)),
      `${what}:\n  ${lines.join('\n  ')}`,
    );
  has(/^scene 1: camera: unknown move "push_in" \(did you mean "push-in"\?\) — use one of push-in, pull-out/, 'an unknown move, the list');
  has(/^scene 2: camera: unknown key 'amout' \(did you mean "amount"\?\)/, 'a near miss');
  has(/^scene 2: camera\.dir: drift goes left, right, up, down — got "north"/, 'dir');
  has(/^scene 3: camera\[0\]\.zoom: must be 0\.5…4/, 'zoom range');
  has(/^scene 3: camera\[2\]\.frame: a point has no size/, 'frame on a point');
  has(/^scene 1: camera: the key at 1 \(1\.00 s\) comes before the key above it/, 'key order');
  has(/^scene 1: camera\[1\]\.look: "the moon" — no label says "the moon".*"the sun"/, 'a target the scene cannot have, with its labels');
  const c = check([{ camera: 'continue' }, { camera: 'whip', block: fig }, { camera: 'continue' }]);
  assert.ok(
    c.some(l => /^scene 1: camera 'continue' — the first scene has nothing before it/.test(l)),
    c.join('\n'),
  );
  assert.ok(
    c.some(l => /^scene 3: camera 'continue' — scene 2's whip is a gesture that lands/.test(l)),
    c.join('\n'),
  );
  const d = check([{ camera: { move: 'push-in', to: 3 } }, { camera: 'continue' }, { camera: 'continue' }]);
  assert.ok(
    d.some(l => /scene 2: camera 'continue' — scene 1's push-in ends at its `to`/.test(l)),
    d.join('\n'),
  );
  const e = check([{}, { camera: 'continue' }, {}], { camera: 'handheld' });
  assert.ok(
    e.some(l => /the video-level camera already runs through both scenes: leave camera out here/.test(l)),
    e.join('\n'),
  );
  const v = check([{}, {}, {}], { camera: 'continue' });
  assert.ok(
    v.some(l => /^camera: 'continue' carries a scene's move/.test(l)),
    v.join('\n'),
  );
  const s = check([{ camera: 'drift', draw: (ctx, S) => S.still(ctx, 'k', 1, () => {}) }, {}, {}]);
  assert.ok(
    s.some(l => /S\.still's plate/.test(l)),
    s.join('\n'),
  );
  const amount = check([
    { camera: { move: 'push-in', amount: 4 } },
    { camera: { move: 'drift', amount: 2 } },
    { camera: { keys: [[0, { zoom: 2 }]], amount: 1 } },
  ]);
  assert.equal(amount.length, 3, amount.join('\n'));
  const vlook = check([{ block: fig }, { block: fig }, {}], {
    camera: [
      [0, { zoom: 1 }],
      [8, { look: 'the moon' }],
    ],
  });
  assert.ok(
    vlook.some(l => /^camera\[1\]\.look: "the moon" — .*\(scene 2, where the key's time falls\)/.test(l)),
    `a video-level key is checked against the scene its time falls in:\n${vlook.join('\n')}`,
  );
  const blur = check([{ camera: { move: 'whip', blur: false } }, { camera: { move: 'whip', blur: 0.25 } }, { camera: { move: 'whip', blur: 2 } }]);
  assert.equal(blur.length, 1, blur.join('\n'));
  assert.match(blur[0], /^scene 3: camera\.blur: the motion blur's shutter — true, false, or 0 \(none\) … 1/);
});

test('motion blur: on by default for a fast move, off on a snapping style, and as written', () => {
  const sc = (R, i) => R.camera.core.rig(i);
  let R = session([{ camera: 'whip' }, { camera: { move: 'whip', blur: false } }, { camera: { move: 'whip', blur: 0.2 } }]);
  assert.equal(sc(R, 0).blur, 0.5, 'the default: a 180° shutter');
  assert.equal(sc(R, 1).blur, 0, 'blur: false');
  assert.equal(sc(R, 2).blur, 0.2, 'a shutter of its own');
  R = session([{ camera: 'whip' }, {}, {}], { style: 'pixel' });
  assert.equal(sc(R, 0).blur, 0, 'pixel art never smears: its pixels stay whole');
  R = session([{ camera: 'push-in' }, {}, { camera: { move: 'whip', blur: 1 } }], { camera: { move: 'static', blur: 0.3, shake: [[1, 0.5]] } });
  assert.equal(sc(R, 0).blur, 0.3, "the video's shutter is the video's: a scene's camera that does not say takes it");
  assert.equal(sc(R, 1).blur, 0.3, "…and where the video's camera frames the scene");
  assert.equal(sc(R, 2).blur, 1, 'a scene that says wins in its scene');
  R = session([{ camera: 'whip' }, { camera: { move: 'drift', amount: 0.1 } }, { camera: { move: 'static', shake: [[1, 1, 0.6]] } }]);
  const smear = (T, i) => R.camera.core.smearAt(T, i);
  assert.ok(smear(0.05, 0) > 40, `a whip smears (${smear(0.05, 0).toFixed(1)} px in the shutter)`);
  assert.equal(smear(1, 0), 0, 'once it has landed it is sharp');
  let most = 0;
  for (let T = 6; T < 12.9; T += 0.1) most = Math.max(most, smear(T, 1));
  assert.equal(most, 0, 'a drift never smears');
  most = 0;
  for (let T = 13; T < 13.3; T += 0.01) most = Math.max(most, smear(T, 2));
  assert.ok(most > 4, `a hard shake smears at its peak (${most.toFixed(1)} px)`);
  assert.equal(smear(14, 2), 0, '…and the frame is sharp once it has settled');
  assert.equal(smear(13.05, 2), smear(13.05, 2), 'a pure function of T');
});

test('describe: the camera in words for a layout finding — empty at the authored framing, the cause and the cure otherwise', () => {
  let R = session([{ camera: { move: 'whip', from: 0.8 } }, { camera: { move: 'whip', from: 0.8, dir: 'left', amount: 0.3 } }, {}]);
  const say = (T, i) => R.camera.describe(T, i);
  // a whip whose `from` is after the scene's start: the world waits where the whip starts — by design, and now said
  assert.equal(
    say(0.43),
    "the camera (whip from 0.80 s, dir right) holds the world 540 px to the right until the whip starts at 0.80 s — a whip starts away and arrives on the authored framing at 1.35 s: leave `from` out (or write from: '@start') to begin on it, or cut into this scene where the whip begins",
  );
  assert.match(say(1.0), /^the camera \(whip from 0\.80 s, dir right\) has the world \d+ px to the right at this time; the whip lands at 1\.35 s$/);
  assert.equal(say(1.4), '', 'landed: the authored framing, nothing to say');
  assert.equal(say(3), '');
  assert.match(
    say(6.3),
    /^the camera \(whip from 0\.80 s, dir left\) holds the world 324 px to the left until/,
    'scene-local times, its own dir and amount',
  );
  assert.equal(say(14), '', 'a scene without a camera');
  // the other shapes: a 'continue' chain, keyframes with an anchor, a video-level shake, the video's own camera
  R = session(
    [
      { camera: { move: 'push-in', ease: 'ioSine' } }, // the ease written: scene 1's hook default (outSine) is not this test's subject
      { camera: 'continue' },
      {
        camera: [
          [0, { zoom: 1 }],
          [1.5, { zoom: 2, x: 300 }],
          ['@end', { zoom: 1 }],
        ],
      },
    ],
    {
      camera: { shake: [['2:1', 0.6, 0.5]] },
    },
  );
  assert.equal(say(0.1), '', 'a push-in barely started: within 0.5 % of the framing');
  assert.equal(say(5.9), "the camera (push-in) has the world zoomed in to 1.06× at this time; the push-in runs on into scene 2 (camera: 'continue')");
  assert.match(
    say(7.1),
    /^the camera \(scene 1's push-in, carried on here by 'continue'; a shake at '2:1' \(1\.00 s\), strength 0\.6\) has the world zoomed in to 1\.\d\d× and turned 0\.\d° (anti)?clockwise at this time$/,
  );
  assert.match(
    say(13.5),
    /^the camera \(keyframes, between the keys at 0\.00 s and 1\.50 s\) has the world 480 px to the right, \d+ px up and zoomed in to 2\.00× at this time$/,
  );
  assert.match(say(16), /between the keys at 1\.50 s and '@end' \(6\.00 s\)\)/, 'an anchor is quoted as written, with the time it resolved to');
  R = session([{}, { camera: { move: 'pull-out', from: 2, amount: 0.2 } }, { camera: 'settle' }], { camera: { move: 'drift', amount: 0.2 } });
  assert.equal(
    say(0.05),
    "the video's camera (drift, dir right) has the world 108 px to the right at this time; the drift runs to the end of the video",
  );
  assert.match(
    say(7),
    /^the camera \(pull-out from 2\.00 s\) holds the world zoomed in to 1\.20× until the pull-out starts at 2\.00 s — a pull-out starts away/,
  );
  assert.match(say(8.5), /; the pull-out opens out to the authored framing at 6\.90 s$/);
  assert.match(
    say(12.1),
    /^the camera \(settle\) has the world \d+ px up and zoomed in to 1\.\d\d× at this time; the settle comes to rest at 1\.60 s$/,
  );
  assert.equal(say(12.1), say(12.1), 'a pure function of T');
  assert.equal(say(NaN), '');
  // without a camera module answering (the page not ready) it says nothing rather than throw
  R.camera.core.session({ titles: [''], scenes: [{ camera: 'whip' }] }, { ready: () => false });
  assert.equal(R.camera.describe(0.1), '');
});

test('validate: a realistic scene keeps its own lens; a static camera may shake it', () => {
  const R = load({ meta: { scenes: 2, sceneDuration: 6 } }),
    lines = load.plain(
      R.validate(
        { titles: ['', ''], scenes: [{ camera: 'push-in' }, { camera: { move: 'static', shake: [[1, 0.4]] } }] },
        { style: { id: 'realistic' } },
      ),
    );
  assert.equal(lines.length, 1, lines.join('\n'));
  assert.match(lines[0], /^scene 1: camera: a realistic scene moves its own lens — write the move in the shot/);
});

test('decorate: every style is classified, and a style module can say it itself', () => {
  const R = load(),
    { traits } = R.camera.core;
  assert.equal(traits({ id: 'noir' }).decorWorld, false, 'noir: weather on the lens');
  assert.equal(traits({ id: 'chalkboard' }).decorWorld, true, 'chalk doodles are on the board');
  assert.equal(traits({ id: 'pixel' }).snap, 12);
  assert.deepEqual(
    ['woodcut', 'halftone', 'stainedglass', 'blueprint', 'flat'].map(id => traits({ id }).frame),
    [48, 29, 16, 56, 0],
    "a print's margin, a comic panel's rule, a window's lead, a drawing's ruled border: on the lens",
  );
  assert.equal(traits({ id: 'flat', camera: { frame: 20 } }).frame, 20, 'style.camera.frame');
  assert.equal(traits({ id: 'noir', decorateInWorld: true }).decorWorld, true, 'style.decorateInWorld wins');
  assert.equal(traits({ id: 'flat', camera: { bgParallax: 0.2 } }).parallax, 0.2, 'style.camera.bgParallax');
  assert.equal(traits({ id: 'an-invented-style' }).decorWorld, false, 'unknown: HUD (a frame stays a frame)');
  assert.equal(traits({ id: 'realistic' }).parallax, 1, 'a realistic shot is the whole picture: a shake moves all of it');
});

test('loop mode: a handheld sway closes over the video', () => {
  const R = session([{ camera: 'handheld' }, { camera: 'continue' }, { camera: 'continue' }], { pageMeta: { loop: 'on' } });
  const a = at(R, 0, 0),
    b = at(R, 18, 2);
  close(a.x, b.x, 1e-6, 'x at the wrap');
  close(a.rot, b.rot, 1e-9, 'rot at the wrap');
});

test('Reel.camera.modify: other modules add energy, the state stays finite', () => {
  const R = session([{ camera: 'static' }, {}, {}]);
  R.camera.modify('test-kick', (s, T) => Object.assign(s, { sx: s.sx + (T > 1 ? 10 : 0) }));
  assert.equal(at(R, 2, 0).sx, 10);
  assert.equal(at(R, 8, 1).sx, 10, 'a scene without a camera gets the energy too');
  R.camera.modify('test-kick', () => ({ x: NaN }));
  assert.throws(() => at(R, 2, 0), /camera modifier 'test-kick' left x = null/);
  R.camera.modify('test-kick', null);
  assert.equal(at(R, 8, 1).sx, 0);
});

test('crop: true — on a key it covers the moves into and out of it; on the camera, all of it; elsewhere a hint names the key', () => {
  const R = session([
    {
      camera: [
        [0, { zoom: 1 }],
        [1.5, { zoom: 4, look: 'figure', crop: true }],
        [3, { zoom: 4 }],
        [4.5, { zoom: 1 }],
      ],
    },
    { camera: { move: 'push-in', amount: 2, crop: true } },
    {
      camera: [
        [0, { zoom: 1 }],
        ['@end', { zoom: 3 }],
      ],
    },
  ]);
  const crop = (T, i) => R.camera.core.crop(T, i);
  assert.equal(crop(0.7, 0).crop, true, 'the move into a crop key');
  assert.equal(crop(1.5, 0).crop, true, 'the crop key itself');
  assert.equal(crop(2.2, 0).crop, true, 'the move out of it (to the next key)');
  assert.equal(crop(3.6, 0).crop, false, 'two keys on: no longer the crop — `crop` does not hold like x / zoom');
  assert.match(
    crop(3.6, 0).hint,
    /^the camera crops it on purpose\? add crop: true to the key at 3\.00 s$/,
    'the hint names the closer key of the pair',
  );
  assert.equal(crop(9, 1).crop, true, 'crop: true on the camera object covers the whole move');
  const h = crop(16, 2);
  assert.equal(h.crop, false);
  assert.match(h.hint, /add crop: true to the key at '@end' \(6\.\d\d s\)/, 'an anchored key is named by its anchor');
  assert.equal(crop(12.01, 2).hint, '', 'at the authored framing (zoom 1) nothing is offered');
  const W = session([{ camera: 'whip' }, {}, {}]);
  assert.equal(W.camera.core.crop(0.1, 0).hint, '', 'a whip carrying a figure off is not a crop');
  assert.equal(W.camera.core.crop(8, 1), null, 'no camera in that scene');
  const P = session([{ camera: { move: 'push-in', amount: 1.5 } }, {}, {}]);
  assert.match(P.camera.core.crop(5, 0).hint, /add crop: true to the camera \(\{ move: 'push-in', …, crop: true \}\)/);
  const V = session([{}, {}, {}], {
    camera: [
      [0, { zoom: 1 }],
      [10, { zoom: 2.5 }],
    ],
  });
  assert.match(V.camera.core.crop(9, 1).hint, /add crop: true to the video camera's key at 10\.00 s on the video's timeline/);
});

test('crop: validated — a boolean, on a camera that moves', () => {
  const R = session([{}, {}, {}]),
    parse = spec => R.camera.core.parse(spec, 'scene 1: camera', 'scene').problems;
  assert.equal(parse([[0, { zoom: 2, crop: true }]]).length, 0);
  assert.equal(parse({ move: 'push-in', crop: true }).length, 0);
  assert.equal(parse({ keys: [[0, { zoom: 2 }]], crop: false }).length, 0);
  assert.match(
    parse([[0, { zoom: 2, crop: 'yes' }]])[0],
    /^scene 1: camera\[0\]\.crop: true says this key crops the figures on purpose .* got "yes"$/,
  );
  assert.match(parse({ move: 'push-in', crop: 1 })[0], /^scene 1: camera\.crop: true says the camera crops .* got 1$/);
  assert.match(parse({ shake: [[1, 0.5]], crop: true })[0], /\.crop: belongs to a camera that moves/);
  assert.match(parse({ move: 'continue', crop: true })[0], /'continue' runs the previous scene's move on as it is — crop cannot change it here/);
});

test("moves: whether a scene's camera moves the world at all (the sheet's border then clips the content)", () => {
  const R = session(
    [
      { camera: 'static' },
      { camera: { move: 'static', shake: [[1, 0.4]] } },
      {
        camera: [
          [0, { zoom: 1 }],
          [3, { zoom: 1 }],
        ],
      },
    ],
    { style: 'woodcut' },
  );
  assert.equal(R.camera.core.rig(0).moves, false, 'locked off: the scene paints as without a camera');
  assert.equal(R.camera.core.rig(1).moves, true, 'a shake moves it');
  assert.equal(R.camera.core.rig(2).moves, false, 'keys that never leave the authored framing');
  const D = session(
    [
      { camera: 'drift' },
      { camera: 'whip' },
      {
        camera: [
          [0, { zoom: 1 }],
          [5.9, { zoom: 1.01 }],
        ],
      },
    ],
    { style: 'woodcut' },
  );
  assert.deepEqual(
    [0, 1, 2].map(i => D.camera.core.rig(i).moves),
    [true, true, true],
  );
});

test("the hand on the content (hx, hy, hz): the content's matrix moves with it, the ground's and the far layers' do not", () => {
  const R = session([{ camera: 'static' }, {}, {}]);
  const st = Object.assign(R.camera.core.identity(), { hx: 12, hy: -8, hz: 1.05 }),
    rest = R.camera.core.identity(),
    m = R.camera.core.matrix(st, 1, [0, 0, 0, 0, 0, 0]),
    moved = Object.assign(R.camera.core.identity(), { x: 552, y: 952, zoom: 1.05 }),
    ref = R.camera.core.matrix(moved, 1, [0, 0, 0, 0, 0, 0]);
  // at depth 1 the hand is the same as moving the camera itself by it
  m.forEach((v, k) => close(v, ref[k], 1e-9, `content matrix [${k}]`));
  // a far layer and the background (painted about its own centre) hold still
  const far = R.camera.core.matrix(st, 0.35, [0, 0, 0, 0, 0, 0]),
    far0 = R.camera.core.matrix(rest, 0.35, [0, 0, 0, 0, 0, 0]),
    bg = R.camera.core.matrix(st, 0.35, [0, 0, 0, 0, 0, 0], 1, [540, 960]),
    bg0 = R.camera.core.matrix(rest, 0.35, [0, 0, 0, 0, 0, 0], 1, [540, 960]);
  assert.deepEqual(far, far0);
  assert.deepEqual(bg, bg0);
  // a state without them (an older modifier) reads as no hand
  const bare = { x: 540, y: 960, zoom: 1, rot: 0, sx: 0, sy: 0, sr: 0, shake: 0 };
  assert.deepEqual(R.camera.core.matrix(bare, 1, [0, 0, 0, 0, 0, 0]), R.camera.core.matrix(rest, 1, [0, 0, 0, 0, 0, 0]));
});
