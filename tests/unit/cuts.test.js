/**
 * cuts.test.js — modules/cuts.js without a browser: the pure geometry of every new cut (the fold's strips, the curl's
 * line and flap, a shape's outline and the size that covers the frame, the liquid surface, the zoom-through's scales,
 * the light leak's envelope, the panels' and the stripes' staggers), the defaults each type brings (its own length and
 * ease, the motion signature's ease and tempo under `//@motion style`, a scene's own keys winning), the registry (every
 * type has a sound, the moving ones say so), the rack (a lens focus track at the word, written at boot) and every bad spec
 * as one build line. The pixels are tests/browser/cuts.py's job.
 * Run with `reely selftest cuts` (or `node --test tests/unit/cuts.test.js`).
 */
'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  load = require('./_load');

const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b} (±${tol})`);
const says = (lines, text) => assert.ok(lines.some(l => l.includes(text)), `expected a line with "${text}" in:\n  ${lines.join('\n  ')}`);
const NEW = ['fold', 'curl', 'shape', 'liquid', 'zoom', 'flash', 'panels', 'stripes'];

/** An engine with n scenes of 4 s in `style` (meta: more //@ keys), and the video built from `scenes`. */
function engine(scenes, style = 'flat', meta = {}, video = {}) {
  const R = load({ meta: Object.assign({ scenes: scenes.length, sceneDuration: 4 }, meta), files: ['styles/_kit.js', `styles/${style}.js`] });
  const v = R.video(Object.assign({ scenes: scenes.map(sc => Object.assign({ bg: 'day', title: 'x', block: { type: 'figure', object: 'sun', at: 0 } }, sc)) }, video));
  return { R, v, problems: load.plain(R.validate(v)) };
}

test('the module registers: id cuts, the rack key, eight transition types with a length, an ease and a sound', () => {
  const R = load(),
    C = R.cuts;
  const ext = R.ext('cuts');
  assert.ok(ext, 'Reel.extend({ id: cuts })');
  assert.deepEqual(load.plain(ext.keys.scene), ['rack']);
  for (const t of NEW) {
    const fn = R.transitions[t];
    assert.equal(typeof fn, 'function', `${t} is a transition`);
    assert.ok(fn.sfx && fn.sfx.fx, `${t} has a sound`);
    const d = fn.defaults();
    assert.ok(d.duration >= 0.5 && d.duration <= 1.6, `${t}: ${d.duration} s`);
    assert.ok(R.ease[d.ease], `${t}: the ease ${d.ease} exists`);
  }
  for (const t of ['fold', 'curl', 'zoom', 'panels']) assert.equal(R.transitions[t].moves, true, `${t} moves the pictures`);
  for (const t of ['shape', 'liquid', 'flash', 'stripes']) assert.ok(!R.transitions[t].moves, `${t} is a mask`);
  assert.equal(R.transitions.zoom.holdTitle, true, 'the zoom-through holds the title like a match');
  assert.deepEqual(Object.keys(C.core.TYPES).sort(), NEW.slice().sort());
});

test('flapStrips: flat at 0 (the flap lies beside the crease), over the crease at π, foreshortened and lit by angle', () => {
  const { flapStrips } = load().cuts.core;
  const flat = flapStrips(500, 300, 0, 1, 540, 2000, 10);
  near(flat[0].a0, 500, 1e-9, 'the first strip starts at the crease');
  near(flat[9].a1, 800, 1e-9, 'the last ends a flap away');
  assert.ok(flat.every(s => s.front && Math.abs(s.s - 1) < 1e-9), 'flat: the front, no perspective');
  const shut = flapStrips(500, 300, Math.PI, 1, 540, 2000, 10);
  near(Math.min(...shut.map(s => s.a0)), 200, 1e-6, 'shut: folded over to the other side');
  assert.ok(shut.every(s => !s.front), 'shut: the back faces the lens');
  const up = flapStrips(500, 300, Math.PI / 3, 1, 500, 2000, 10);
  assert.ok(up[9].s > up[0].s && up[0].s >= 1, 'the free edge is nearer the lens: larger');
  assert.ok(up[0].lit < flat[0].lit, 'a flap tilted away from the light takes less of it');
  const mirror = flapStrips(500, 300, Math.PI / 3, -1, 500, 2000, 10);
  near(500 - mirror[9].a0, up[9].a1 - 500, 1e-6, 'sgn −1 mirrors the flap about the crease');
});

test('curlGeometry: the line sweeps from the corner across the frame; the flap is the peeled part, reflected', () => {
  const { curlGeometry } = load().cuts.core;
  const a = curlGeometry(0, 'bottom-right', 0, 0, 1080, 1920),
    m = curlGeometry(0.5, 'bottom-right', 0, 0, 1080, 1920),
    b = curlGeometry(1, 'bottom-right', 0, 0, 1080, 1920);
  assert.ok(a.flap.length === 0 || a.flap.every(p => Math.hypot(p[0] - 1080, p[1] - 1920) < 2), 'nothing peeled at 0');
  assert.equal(b.flat.length, 0, 'the whole page is peeled at 1');
  assert.ok(m.flat.length >= 3 && m.flap.length >= 3, 'half way: a page and a flap');
  // the corner's image lies on the far side of the line, and the line is the perpendicular bisector of corner → tip
  const q = p => p[0] * m.d[0] + p[1] * m.d[1];
  near((q([1080, 1920]) + q(m.tip)) / 2, m.L, 1e-6, 'the tip is the corner reflected over the line');
  for (const from of ['top-left', 'top-right', 'bottom-left']) {
    const g = curlGeometry(0.3, from, 0, 0, 1080, 1920);
    assert.ok(g.flap.length >= 3, `${from} peels`);
  }
});

test('shapePath and coverOf: closed outlines about the point; the cover size covers the frame', () => {
  const { shapePath, coverOf } = load().cuts.core;
  const c = shapePath('circle', 540, 960, 400, 0, 0, 1);
  assert.equal(c.length, 64);
  for (const p of c) near(Math.hypot(p[0] - 540, p[1] - 960), 200, 1e-6, 'a circle of the size');
  const d = shapePath('diamond', 0, 0, 200, 0, 0, 1);
  assert.equal(d.length, 4);
  const b1 = shapePath('blob', 0, 0, 200, 0, 0.5, 3),
    b2 = shapePath('blob', 0, 0, 200, 0, 0.5, 3),
    b3 = shapePath('blob', 0, 0, 200, 0, 0.9, 3);
  assert.deepEqual(load.plain(b1), load.plain(b2), 'the same time, the same blob');
  assert.notDeepEqual(load.plain(b1), load.plain(b3), 'the blob wobbles in time');
  const r = Math.hypot(1080, 1920) / 2;
  assert.equal(coverOf('circle', r), 2 * r);
  near(coverOf('diamond', r) / Math.SQRT2 / 2, r, 1e-9, "a diamond's inscribed circle");
  assert.ok(coverOf('star', r) > coverOf('blob', r) && coverOf('blob', r) > coverOf('circle', r), 'a spikier shape grows larger to cover');
});

test('the envelopes: zoom-through, light leak, panels and stripes start on A and end on B', () => {
  const { zoomScale, flashEnvelope, panelOffsets, stripeSpans, liquidEdge } = load().cuts.core;
  const z0 = zoomScale(0, 3),
    z1 = zoomScale(1, 3);
  near(z0.a, 1, 1e-9, 'A starts as authored');
  near(z1.b, 1, 1e-9, 'B lands as authored');
  assert.equal(z0.mix, 0);
  assert.equal(z1.mix, 1);
  assert.ok(zoomScale(0.5, 3).a > 2 && zoomScale(0.5, 3).flash > 0.99, 'the crossing: A deep in, the breath of light');
  for (let p = 0; p <= 1; p += 0.05) assert.ok(zoomScale(p + 0.05, 3).a >= zoomScale(p, 3).a - 1e-12, 'A only rushes in');
  const f0 = flashEnvelope(0, 0.6),
    f1 = flashEnvelope(1, 0.6),
    fm = flashEnvelope(0.5, 0.6);
  assert.ok(f0.leak < 1e-6 && f1.leak < 1e-6 && f0.mix === 0 && f1.mix === 1, 'the leak comes and goes');
  near(fm.white, 0.6, 1e-9, 'the peak is the white');
  const s0 = panelOffsets(0, 4),
    s1 = panelOffsets(1, 4),
    sm = panelOffsets(0.4, 4);
  assert.ok(s0.every(x => x === 0) && s1.every(x => Math.abs(x - 1) < 1e-9), 'the panels travel 0 → 1');
  assert.ok(new Set(sm.map(x => x.toFixed(4))).size > 1, 'staggered');
  const t0 = stripeSpans(0, 7),
    t1 = stripeSpans(1, 7),
    tm = stripeSpans(0.3, 7);
  assert.ok(t0.every(x => x.c === 0 && x.b === 0) && t1.every(x => x.c > 0.999 && x.b > 0.999), 'the stripes fill');
  assert.ok(tm.every(x => x.c >= x.b), 'the colour leads the picture');
  assert.ok(tm[0].c > tm[6].c, 'one after another');
  near(liquidEdge(500, 100, 0.3, 0, 2, 1), 500, 1e-12, 'no amplitude: a level surface');
  assert.ok(Math.abs(liquidEdge(500, 100, 0.3, 40, 3, 1) - 500) <= 40 * 1.22 + 1e-9, 'the waves stay inside their amplitude');
});

test('defaults: a type brings its own length and ease; //@motion style lends the signature', () => {
  {
    const { R } = engine([{}, { transition: { type: 'fold' } }]);
    const d = R.transitions.fold.defaults();
    near(d.duration, R.cuts.core.TYPES.fold.duration, 1e-9, "fold's own length (classic motion)");
    assert.equal(d.ease, R.cuts.core.TYPES.fold.ease);
  }
  {
    const { R } = engine([{}, { transition: { type: 'fold' } }, { transition: { type: 'zoom' } }], 'noir', { motion: 'style', style: 'noir' });
    const sig = R.motion.sig(),
      d = R.transitions.fold.defaults(),
      z = R.transitions.zoom.defaults();
    assert.equal(d.ease, sig.camera.ease, "under //@motion style a fold takes the signature's camera ease");
    assert.ok(d.duration > R.cuts.core.TYPES.fold.duration, `noir is slow: ${d.duration}`);
    assert.equal(z.ease, 'linear', 'the zoom keeps its own timing (its envelope is the ease)');
  }
  const C = load().cuts.core;
  assert.deepEqual(load.plain(C.defaultsOf('panels', null)), { duration: 0.95, ease: 'linear' });
  const fast = C.defaultsOf('curl', { camera: { ease: 'ioQuad' }, tempo: 0.2 });
  assert.equal(fast.ease, 'ioQuad');
  near(fast.duration, 1.05 * 0.85, 1e-3, 'the tempo is clamped');
  // engine.js lays a type's defaults under the scene's own keys (transitionFor): only the new types carry them
  const R = load();
  for (const t of ['dissolve', 'wipe', 'iris', 'push', 'slide', 'match', 'morph']) if (R.transitions[t]) assert.ok(!R.transitions[t].defaults, `${t} has no defaults: old videos are unchanged`);
  assert.match(require('fs').readFileSync(require('path').join(__dirname, '..', '..', 'engine.js'), 'utf8'), /fn && fn\.defaults \? \(typeof fn\.defaults === 'function' \? fn\.defaults\(i\) : fn\.defaults\) : null,\s*\/\/[^\n]*\n\s*own,/, 'the defaults sit under the scene');
});

test('rack: a lens focus track from near onto the figure, centred on the word; aperture 0.6 unless written', () => {
  const C = load().cuts.core;
  assert.deepEqual(load.plain(C.rackFocus(2, {})), [[0, 'near'], [1.7, 'near'], [2.3, 'figure', 'ioCubic']]);
  assert.deepEqual(load.plain(C.rackFocus(0.1, { from: 'far', to: 1, dur: 1 })), [[0, 'far'], [0, 'far'], [1, 1, 'ioCubic']]);
  const { R, v, problems } = engine([{}, { rack: 2.5, planes: [{ depth: 2.4, object: 'leaf', at: [200, 1200] }] }, { rack: { at: 1, to: 'far', aperture: 0.3 }, lens: { vignette: 0.2 } }]);
  assert.deepEqual(problems, []);
  R.ext('cuts').boot({ video: v }); // Reel.boot's hook (no canvas here): before modules/multiplane.js reads the lens
  const s1 = v.scenes[1].lens,
    s2 = v.scenes[2].lens;
  assert.equal(s1.aperture, 0.6);
  const f1 = load.plain(s1.focus);
  assert.deepEqual(f1.map(k => k.slice(1)), [['near'], ['near'], ['figure', 'ioCubic']]);
  f1.forEach((k, j) => near(k[0], [0, 2.2, 2.8][j], 1e-9, `key ${j}`));
  assert.equal(s2.aperture, 0.3);
  assert.equal(s2.vignette, 0.2, "the scene's lens keys stay");
  assert.equal(load.plain(s2.focus)[2][1], 'far');
});

test('a good spec says nothing; every bad spec is one line that says what to write', () => {
  const ok = engine([
    {},
    { transition: { type: 'fold', dir: 'up', crease: 0.4, shadow: 0.5 } },
    { transition: { type: 'curl', from: 'top-left' } },
    { transition: { type: 'shape', shape: 'heart', at: [540, 900], spin: 90 } },
    { transition: { type: 'liquid', dir: 'right', waves: 3, color: 2 } },
    { transition: { type: 'zoom', amount: 4, blur: false } },
    { transition: { type: 'flash', peak: 0.3 } },
    { transition: { type: 'panels', count: 4, dir: 'down' } },
    { transition: { type: 'stripes', count: 9, angle: 20 } },
  ]);
  assert.deepEqual(ok.problems, []);
  const bad = tr => engine([{}, { transition: tr }]).problems;
  says(bad({ type: 'fold', dir: 'sideways' }), 'dir must be');
  says(bad({ type: 'fold', creese: 0.4 }), 'has no key "creese"');
  says(bad({ type: 'curl', from: 'middle' }), 'the corner that peels');
  says(bad({ type: 'shape', shape: 'hexagram' }), 'must be circle');
  says(bad({ type: 'shape', at: 'centre' }), 'a point [x, y]');
  says(bad({ type: 'zoom', amount: 12 }), 'amount must be a number 1.5…6');
  says(bad({ type: 'panels', count: 9 }), 'count must be a number 2…6');
  says(bad({ type: 'stripes', count: 2 }), 'count must be a number 3…14');
  says(bad({ type: 'stripes', angle: 80 }), 'angle must be a number -45…45');
  const rack = sc => engine([{}, Object.assign({ say: undefined }, sc)]).problems;
  says(rack({ rack: { at: 1, speed: 2 } }), 'rack has no key "speed"');
  says(rack({ rack: { at: 1, dur: 9 } }), 'rack.dur must be seconds');
  says(rack({ rack: 1, lens: { focus: 'near' } }), 'keep one');
  says(rack({ rack: 1, lens: false }), 'drop one');
  says(rack({ rack: [1, 2] }), "rack is a word ('@word')");
  for (const l of bad({ type: 'fold', dir: 'x', creese: 1 })) assert.ok(!l.includes('\n'), `one line: ${l}`);
});

test("the kit's own `split` (two doors) keeps its name and its keys: a genome's split still builds", () => {
  const { R, problems } = engine([{}, { transition: { type: 'split', vertical: true } }]);
  assert.deepEqual(problems, []);
  assert.ok(!R.transitions.split.defaults, "the kit's split is not one of the new types");
});

test('the fold block: three styles, its checks, and its entrance length', () => {
  const R = load(),
    B = R.blocks.types.fold;
  assert.ok(B, 'a fold block is defined');
  const fails = spec => {
    const out = [];
    B.check(spec, m => out.push(m));
    return out;
  };
  assert.deepEqual(fails({ style: 'gatefold', label: 'one idea' }), []);
  assert.deepEqual(fails({ style: 'accordion', object: 'sun', panels: 4 }), []);
  says(fails({ style: 'origami', label: 'x' }), 'style must be gatefold, accordion, corner');
  says(fails({ style: 'accordion', label: 'x', panels: 7 }), 'panels must be');
  says(fails({ label: 'x', dur: 9 }), 'dur must be');
  says(fails({}), 'needs a `label` or an `object`');
  near(B.lands({}, false, 1), 1.1, 1e-9, 'it lands 1.1 s after it starts');
  near(B.lands({ dur: 2 }, false, 1), 2, 1e-9, 'or `dur`');
});
