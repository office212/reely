/**
 * frame0.test.js — when a block exists: `at`, `enter` and `land` (blocks.js `timing`), what they do to every block type,
 * and what the build says about a wrong one. The blocks are drawn here for real, onto a canvas that only takes notes.
 * The pixels are tests/browser/frame0.py's job.
 */
'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  load = require('./_load');

/**
 * One scene to draw blocks into, without a browser: the engine in a vm, a 2D context that swallows every call (text is
 * measured at 20 px a character), and brushes that write down how far each stroke / fill / object has come (1 = complete).
 *   draw(spec, t) → { texts: { label: settled }, parts: [progress, …], figures: n }
 */
function stage(o = {}) {
  const R = load({ meta: Object.assign({ scenes: 3, sceneDuration: o.dur || 6 }, o.meta) }),
    // a frame context as the layout QA knows one (bug 2): base scale 1, the identity transform
    ctx = new Proxy({ font: '', __scale: 1, getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }), measureText: s => ({ width: String(s).length * 20 }) }, { get: (c, k) => (k in c ? c[k] : () => {}), set: (c, k, v) => ((c[k] = v), true) });
  let parts = [];
  const S = {
    i: 0,
    t: 0,
    T: 0,
    dur: o.dur || 6,
    stage: R.ZONES.stage,
    pal: { list: ['#111111', '#222222', '#333333', '#444444', '#555555', '#666666'], accent: '#ff0000', white: '#ffffff' },
    ink: '#000000',
    at: spec => R.timeOf(0, spec),
    rng: () => R.rng(1),
    paint: {
      fill: (c, p, q) => parts.push(q.grow == null ? 1 : q.grow),
      stroke: (c, p, q) => parts.push(q.progress == null ? 1 : q.progress),
      dot: () => parts.push(1), // a dot's entrance is in its radius; the labels beside it tell the same story
    },
    obj: (c, name, x, y, size, q) => parts.push(q.k == null ? 1 : q.k),
  };
  const draw = (spec, t) => {
    S.t = S.T = t;
    S.blocks = [spec];
    parts = [];
    R.qa.items = [];
    R.qa.on = true;
    R.blocks.render(ctx, S);
    R.qa.on = false;
    const texts = {};
    for (const it of R.qa.items) if (it.kind === 'text') texts[it.text] = it.settled;
    return { texts, parts, figures: R.qa.items.filter(it => it.kind === 'figure').length };
  };
  return { R, S, draw, timing: spec => R.blocks.timing(S, spec) };
}
const near = (a, b, what, tol = 1e-5) => assert.ok(Math.abs(a - b) <= tol, `${what}: expected ${b}, got ${a}`);

// Every block type, with what its main picture is called on screen (the label `land` promises to have landed).
const BLOCKS = {
  figure: { spec: { type: 'figure', object: 'sun', label: 'white light', note: 'all colours', badge: '?' }, main: ['white light'], len: 0.85 },
  comparison: { spec: { type: 'comparison', left: { object: 'drop', label: 'water', value: '1.00' }, right: { object: 'ice', label: 'ice', value: '0.92', note: 'lighter' }, highlight: 'right' }, main: ['water', 'ice', '0.92'], len: 0.8 },
  cutaway: { spec: { type: 'cutaway', layers: [{ label: 'top' }, { label: 'middle', object: 'fish' }, { label: 'bottom' }] }, main: ['top', 'middle', 'bottom'], len: 0.8 },
  flow: { spec: { type: 'flow', steps: [{ label: 'first' }, { label: 'second' }, { label: 'third' }] }, main: ['first', 'second', 'third', '3'], len: 0.75 },
  counter: { spec: { type: 'counter', to: 100000, suffix: '×', unit: 'more air', label: 'at sunset', object: 'sun', dur: 1.2 }, main: ['100,000×'], len: 1.2 }, // a big number: one that is not there 0.06 s early
  timeline: { spec: { type: 'timeline', events: [{ when: 'dawn', label: 'red sky' }, { when: 'noon', label: 'blue sky' }, { when: 'dusk', label: 'red again' }] }, main: ['dawn', 'noon', 'dusk', 'red again'], len: 0.75 },
  zoom: { spec: { type: 'zoom', object: 'cloud', sourceLabel: 'a cloud', detail: { object: 'molecule', count: 5, arrange: 'ring' }, label: 'molecules' }, main: ['a cloud', 'molecules'], len: 2.0 },
  graph: { spec: { type: 'graph', title: 'Scatter', data: [{ label: 'red', value: 1 }, { label: 'green', value: 3 }, { label: 'blue', value: 4.9 }], unit: '×' }, main: ['red', 'blue', '4.9×'], len: 0.85 },
};
const copy = (spec, more) => Object.assign(JSON.parse(JSON.stringify(spec)), more);
const complete = (shot, what) => {
  const late = Object.keys(shot.texts).filter(k => !shot.texts[k] && k !== 'colour');
  assert.deepEqual(late, [], `${what}: labels still on their way in`);
  assert.ok(shot.parts.length > 0 && shot.parts.every(k => k >= 1), `${what}: every stroke, fill and object complete — got ${JSON.stringify(shot.parts)}`);
};

test('timing: `at` is the start of the entrance, default 1.0 — unchanged for every time after the first instant', () => {
  const { timing } = stage();
  for (const [spec, T] of [[{ type: 'figure' }, 1.0], [{ type: 'figure', at: 0.6 }, 0.6], [{ type: 'figure', at: 0.001 }, 0.001], [{ type: 'figure', at: '@start+2.5' }, 2.5], [{ type: 'figure', at: '@end-1' }, 5], [{ type: 'figure', at: 0.6, enter: 'pop' }, 0.6]]) {
    const tm = timing(spec);
    assert.equal(tm.T, T, `T of ${JSON.stringify(spec)}`);
    assert.equal(tm.ev(0.8), T + 0.8, 'what happens inside an ordinary block keeps its offset from the start');
    assert.equal(tm.present, false);
  }
});

test('timing: an `at` at or before the first instant means present — a start of −∞, so nothing timed from it is ever under way', () => {
  const { R, timing } = stage();
  assert.equal(R.blocks.PRESENT, -Infinity);
  for (const at of [0, -0.4, '@start', '@start-2', '0']) {
    const tm = timing({ type: 'figure', at });
    assert.equal(tm.T, -Infinity, `at: ${JSON.stringify(at)}`);
    assert.equal(tm.ev(0.8), -Infinity);
    assert.equal(tm.present, true);
    assert.equal(R.blocks.pop({ t: 0 }, tm.T - 0.25), 1, 'an entrance timed from a present block is complete at t = 0');
  }
});

test("timing: enter: 'none' is present whatever `at` says; `at` then times only what happens inside", () => {
  const { timing } = stage();
  let tm = timing({ type: 'figure', enter: 'none' });
  assert.deepEqual([tm.T, tm.ev(0.8), tm.present], [-Infinity, -Infinity, true]);
  tm = timing({ type: 'figure', enter: 'none', at: 1.5 });
  assert.deepEqual([tm.T, tm.ev(0), tm.ev(0.8), tm.present], [-Infinity, 1.5, 1.5, true], 'no entrance to wait for: the event is ON `at`');
  tm = timing({ type: 'figure', enter: 'none', at: 0 });
  assert.deepEqual([tm.T, tm.ev(0.8)], [-Infinity, -Infinity]);
  tm = timing({ type: 'counter', to: 5, dur: 1.2, enter: 'none', land: 3 });
  assert.equal(tm.T, -Infinity);
  near(tm.ev(0), 1.8, 'the count of a present counter ends on `land`');
});

test('timing: `land` is the END of the entrance — start = land − the entrance of that block', () => {
  const { timing } = stage();
  near(timing({ type: 'figure', object: 'sun', label: 'x', land: 2 }).T, 2 - 0.85, 'figure with a label');
  near(timing({ type: 'figure', object: 'sun', land: 2 }).T, 2 - 0.7, 'figure without a label');
  near(timing({ type: 'counter', to: 5, land: 3 }).T, 3 - 1.6, 'counter, default dur');
  near(timing({ type: 'counter', to: 5, dur: 1.2, land: 2 }).T, 0.8, 'counter, dur 1.2');
  near(timing({ type: 'zoom', object: 'cloud', detail: { object: 'molecule' }, label: 'm', land: 4 }).T, 4 - 2.0, 'zoom: source, lens, detail and label');
  near(timing({ type: 'zoom', object: 'cloud', detail: { object: 'molecule' }, zoomAt: 3, land: 2 }).T, 2 - 0.6, 'zoom with its own zoomAt: the source alone');
  near(timing({ type: 'nothing-registered', land: 2 }).T, 1.5, 'a block that names no entrance: a pop');
  // a landing so early that the start is before the scene: the entrance is under way on the first frame and still ends on time
  const early = timing({ type: 'figure', object: 'sun', label: 'x', land: 0.5 });
  near(early.T, -0.35, 'land: 0.5');
  assert.equal(early.present, false);
  assert.ok(timing({ type: 'figure', object: 'sun', land: 2 }).T < 2 - 0.7, 'a hair early, so the frame AT `land` is settled whatever the rounding');
  for (const land of [0, -1, '@start']) assert.equal(timing({ type: 'figure', object: 'sun', land }).T, -Infinity, `land: ${JSON.stringify(land)} has landed before the scene starts`);
});

test('timing: `land` on a block made of items waits for the last item that follows the block — with the stagger the draw will use', () => {
  const three = more => Object.assign({ type: 'graph', data: [{ label: 'a', value: 1 }, { label: 'b', value: 2 }, { label: 'c', value: 3 }] }, more);
  // plenty of scene left: the stagger is at its 0.8 s ceiling
  near(stage({ dur: 8 }).timing(three({ land: 5 })).T, 5 - 0.85 - 2 * 0.8, 'dur 8, land 5');
  // almost none left: the 0.25 s floor
  near(stage({ dur: 4 }).timing(three({ land: 3.5 })).T, 3.5 - 0.85 - 2 * 0.25, 'dur 4, land 3.5');
  // in between the stagger depends on the start and the start on the stagger: (4.5 − 3.3 + 0.85 − 1.6) / 1 = 0.45
  near(stage({ dur: 4.5 }).timing(three({ land: 3.3 })).T, 3.3 - 0.85 - 2 * 0.45, 'dur 4.5, land 3.3');
  near(stage({ dur: 8 }).timing(three({ land: 5, stagger: 0.3 })).T, 5 - 0.85 - 2 * 0.3, 'an explicit stagger');
  // an item with a time of its own does not hold the block back
  const own = three({ land: 5 });
  own.data[2].at = 5.5;
  near(stage({ dur: 8 }).timing(own).T, 5 - 0.85 - 0.8, 'two of three items follow the block');
});

test('timing: `land` on a spoken word — the block has arrived as the word starts (with .end: as it ends)', () => {
  // scene 1 says "Ice floats. Ice is lighter." — word times as build.py writes them into __VIDEO_META__ (the lead is 0.9 s)
  const words = [['Ice', 0.9, 1.1], ['floats.', 1.2, 1.7], ['Ice', 2.0, 2.2], ['is', 2.25, 2.4], ['lighter.', 2.5, 3.2]],
    { R, timing, draw } = stage({ dur: 4, meta: { sceneDurations: [4, 4, 4], narration: { scenes: [{ duration: 4, words }, { duration: 4, words: [] }, { duration: 4, words: [] }] } } });
  near(timing({ type: 'figure', object: 'ice', label: 'ice', land: '@lighter' }).T, 2.5 - 0.85, "land: '@lighter'");
  near(timing({ type: 'counter', to: 9, dur: 1.2, land: '@lighter.end' }).T, 3.2 - 1.2, "land: '@lighter.end'");
  near(timing({ type: 'figure', object: 'ice', land: '@ice#2-0.1' }).T, 1.9 - 0.7, 'an occurrence and an offset');
  const fig = { type: 'figure', object: 'ice', label: 'solid water', land: '@lighter' };
  assert.equal(draw(fig, 2.5).texts['solid water'], true, 'settled on the frame the word starts');
  assert.notEqual(draw(fig, 2.44).texts['solid water'], true, '…and not 0.06 s before it');
  // the first word of a scene comes 0.9 s in: an entrance longer than that is under way on the first frame, and still ends on the word
  const count = { type: 'counter', to: 90, land: '@ice' };
  near(timing(count).T, 0.9 - 1.6, 'a 1.6 s count landing on the first word started before the scene');
  assert.notEqual(Object.keys(draw(count, 0).texts)[0], '90', 'mid-count on the first frame');
  assert.equal(Object.keys(draw(count, 0.9).texts)[0], '90');
  // a word the scene does not say fails the build, like every other anchor
  const problems = load.plain(R.blocks.validate({ scenes: [{ blocks: [{ type: 'figure', object: 'sun', land: '@gravity' }] }, {}, {}], titles: ['', '', ''] }));
  assert.match(problems[0], /^scene 1 block 1 \(figure\)\.land: the word anchor "@gravity" matches nothing in its narration "Ice floats\. Ice is lighter\."/);
});

test('//@loop on: a block that names no time is present; `at`, `land` or enter: \'pop\' bring the entrance back', () => {
  const { timing } = stage({ meta: { loop: 'on' } });
  assert.equal(timing({ type: 'figure' }).T, -Infinity);
  assert.equal(timing({ type: 'figure' }).present, true);
  assert.equal(timing({ type: 'figure', enter: 'pop' }).T, 1.0);
  assert.equal(timing({ type: 'figure', at: 1.5 }).T, 1.5);
  near(timing({ type: 'figure', object: 'sun', land: 2 }).T, 1.3, 'land in a loop');
  assert.equal(stage({ meta: { loop: 'off' } }).timing({ type: 'figure' }).T, 1.0, '//@loop off');
});

for (const [name, b] of Object.entries(BLOCKS)) {
  test(`${name}: present on the first frame with at: 0, with enter: 'none', and in a loop — complete, and the same picture later`, () => {
    for (const [how, more, meta] of [['at: 0', { at: 0 }], ["enter: 'none'", { enter: 'none' }], ['//@loop on', {}, { loop: 'on' }]]) {
      const { draw } = stage({ meta }),
        first = draw(copy(b.spec, more), 0);
      complete(first, `${name}, ${how}, t = 0`);
      for (const label of b.main) assert.equal(first.texts[label], true, `${name}, ${how}, t = 0: “${label}” is on screen and settled (have: ${Object.keys(first.texts).join(', ')})`);
      assert.ok(first.figures > 0, `${name}, ${how}: a figure is reported to the layout QA at t = 0`);
      assert.deepEqual(draw(copy(b.spec, more), 3.7), first, `${name}, ${how}: nothing about it changes later`);
    }
  });

  test(`${name}: with the default at it is NOT on the first frame (the bug's other half: nothing changed for at > 0)`, () => {
    const { draw } = stage(),
      first = draw(copy(b.spec), 0);
    assert.deepEqual(first.texts, {}, `${name} at t = 0`);
    assert.equal(first.figures, 0, `${name}: no figure at t = 0`);
    assert.deepEqual(first.parts, [], `${name}: nothing drawn at t = 0`);
  });

  test(`${name}: land — the main picture has landed AT that time, and not 0.06 s before it`, () => {
    const { draw, timing, R } = stage(),
      spec = copy(b.spec, { land: 4 });
    near(R.blocks.types[name].lands(spec, false), b.len, `${name}: the entrance its catalog line promises`);
    const at = draw(spec, 4),
      before = draw(spec, 4 - 0.06);
    for (const label of b.main) assert.equal(at.texts[label], true, `${name}, land: 4, t = 4: “${label}” has landed (have: ${JSON.stringify(at.texts)})`);
    assert.ok(b.main.some(label => before.texts[label] !== true), `${name}, land: 4, t = 3.94: something of the main picture is still arriving (the entrance is not longer than it has to be)`);
    assert.ok(timing(spec).T > 0 && timing(spec).T < 4);
  });
}

test('figure: the badge — pops 0.8 s into an entrance, ON `at` when the block is present, on badgeAt when it has one', () => {
  const { draw } = stage(),
    f = more => Object.assign({ type: 'figure', object: 'sun', label: 'sun', badge: '?' }, more),
    badge = (spec, t) => draw(spec, t).texts['?'];
  assert.equal(badge(f({ at: 1 }), 1.79), undefined);
  assert.equal(badge(f({ at: 1 }), 2.4), true);
  assert.equal(badge(f({ enter: 'none', at: 2 }), 1.99), undefined, 'present block: the badge waits for `at`');
  assert.equal(draw(f({ enter: 'none', at: 2 }), 0).texts.sun, true, '…while the figure is there from the first frame');
  assert.equal(badge(f({ enter: 'none', at: 2 }), 2.5), true);
  assert.equal(badge(f({ at: 0, badgeAt: 2 }), 1.9), undefined, 'at: 0 with a later badgeAt: the badge still pops later');
  assert.equal(badge(f({ at: 0, badgeAt: 2 }), 2.5), true);
  assert.equal(badge(f({ at: 1, badgeAt: 0 }), 0), true, 'a badgeAt at the first instant is present too');
});

test('counter: present without an `at` it shows its value; present with one it waits at `from` and counts on it', () => {
  const { draw } = stage(),
    c = more => Object.assign({ type: 'counter', from: 3, to: 1, dur: 1 }, more),
    number = (spec, t) => Object.keys(draw(spec, t).texts)[0];
  assert.equal(number(c({ at: 0 }), 0), '1');
  assert.equal(number(c({ enter: 'none' }), 0), '1');
  assert.equal(number(c({ enter: 'none', at: 2 }), 0), '3');
  assert.equal(number(c({ enter: 'none', at: 2 }), 2), '3');
  assert.equal(number(c({ enter: 'none', at: 2 }), 3), '1');
  assert.equal(number(c({ enter: 'none', land: 3 }), 1.9), '3', 'present, landing at 3: still waiting at 1.9');
  assert.equal(number(c({ enter: 'none', land: 3 }), 3), '1');
});

test('zoom: at: 0 with a later zoomAt — the source is there, the lens still opens later', () => {
  const { draw } = stage(),
    z = more => Object.assign({ type: 'zoom', object: 'cloud', sourceLabel: 'a cloud', detail: { object: 'molecule' }, label: 'inside' }, more);
  let shot = draw(z({ at: 0, zoomAt: 2 }), 0);
  assert.equal(shot.texts['a cloud'], true);
  assert.equal(shot.texts.inside, undefined, 'the lens label is not there before the lens');
  assert.equal(shot.figures, 1, 'only the source');
  shot = draw(z({ at: 0, zoomAt: 2 }), 3.2);
  assert.equal(shot.texts.inside, true);
  assert.equal(shot.figures, 2, 'source and lens');
  shot = draw(z({ enter: 'none', at: 2 }), 1.4);
  assert.deepEqual([shot.texts['a cloud'], shot.figures], [true, 1], "enter: 'none', at: 2 — the lens opens ON `at`, not 0.9 s after it");
  assert.equal(draw(z({ enter: 'none', at: 2 }), 2.1).figures, 2);
});

test('items: one with a later `at` of its own still enters later; one with at: 0 or a `land` is timed on its own', () => {
  const { draw } = stage(),
    flow = (more, steps) => Object.assign({ type: 'flow', steps: steps || [{ label: 'first' }, { label: 'second', at: 2 }, { label: 'third', at: 3 }] }, more);
  let shot = draw(flow({ at: 0 }), 0);
  assert.deepEqual(shot.texts, { first: true, 1: true }, 'at: 0 — the step without a time is there, the two with their own are not');
  assert.deepEqual(Object.keys(draw(flow({ at: 0 }), 2.9).texts).sort(), ['1', '2', 'first', 'second']);
  assert.equal(draw(flow({ at: 0 }), 4).texts.third, true);
  // enter: 'none' with an `at`: the items that follow the block are staggered from it
  shot = draw(flow({ enter: 'none', at: 2 }, [{ label: 'first' }, { label: 'second' }, { label: 'third' }]), 1.5);
  assert.deepEqual(shot.texts, {}, "enter: 'none', at: 2 — the steps are what happens inside a flow: they start on `at`");
  // a block that pops at 1.0 with one item that was always there
  shot = draw(flow({}, [{ label: 'first', at: 0 }, { label: 'second' }, { label: 'third' }]), 0);
  assert.deepEqual(shot.texts, { first: true, 1: true }, 'an item with at: 0 is present inside a block that is not');
  // an item that lands: its label is settled at that time, not 0.06 s earlier (a flow step takes 0.75 s)
  const landing = flow({ at: 0 }, [{ label: 'first' }, { label: 'second', land: 3 }, { label: 'third', at: 5 }]);
  assert.equal(draw(landing, 3).texts.second, true);
  assert.notEqual(draw(landing, 2.94).texts.second, true);
  assert.equal(draw(landing, 2.2).texts.second, undefined, 'and it starts 0.75 s before');
});

test('timeline: a present block has its whole line; a popping one still draws it event by event', () => {
  const { draw } = stage(),
    tl = more => Object.assign({ type: 'timeline', events: [{ when: 'a', label: 'x' }, { when: 'b', label: 'y', at: 3 }] }, more);
  assert.equal(draw(tl({ at: 0 }), 0).parts[0], 1, 'present: the line is complete though the second event comes later');
  assert.ok(draw(tl({ at: 1 }), 1.2).parts[0] < 1, 'popping: the line is on its way');
});

test('validate: enter, land and at — one line each, naming the scene, the block and what to write', () => {
  const { R } = stage(),
    problems = block => load.plain(R.blocks.validate({ scenes: [{ blocks: [block] }, {}, {}], titles: ['', '', ''] })),
    fig = more => Object.assign({ type: 'figure', object: 'sun' }, more);
  assert.deepEqual(problems(fig({ enter: 'none' })), [], "enter: 'none' is not a time");
  assert.deepEqual(problems(fig({ enter: 'pop', at: 2 })), []);
  assert.deepEqual(problems(fig({ land: 2 })), []);
  assert.deepEqual(problems(fig({ land: '@start+1.5' })), [], 'land takes an anchor');
  assert.deepEqual(problems(fig({ enter: 'none', land: 2 })), []);
  let p = problems(fig({ enter: 'slide' }));
  assert.equal(p.length, 1);
  assert.match(p[0], /^scene 1 block 1 \(figure\): enter must be 'none' .* or 'pop' .*got "slide"/);
  p = problems(fig({ enter: 0 }));
  assert.match(p[0], /enter must be 'none'.*got 0 — a time goes in `at` or `land`/, 'the actor\'s `enter` is a time; a block\'s is not');
  p = problems(fig({ at: 1, land: 2 }));
  assert.equal(p.length, 1);
  assert.match(p[0], /^scene 1 block 1 \(figure\): `at` and `land` cannot both be set \(at: 1, land: 2\).*keep one/);
  p = problems(fig({ land: '@nowhere' }));
  assert.equal(p.length, 1);
  assert.match(p[0], /^scene 1 block 1 \(figure\)\.land: the word anchor "@nowhere" needs a narration manifest/, 'land is resolved like every other time');
  assert.match(problems(fig({ land: 'soon' }))[0], /\.land: cannot read the time "soon"/);
  assert.match(problems(fig({ land: true }))[0], /\.land: must be seconds or a word anchor such as '@word' \(got true\)/);
  // items
  const flow = step => ({ type: 'flow', steps: [{ label: 'a' }, Object.assign({ label: 'b' }, step)] });
  assert.deepEqual(problems(flow({ land: 2 })), []);
  assert.match(problems(flow({ at: 1, land: 2 }))[0], /steps\[1\]: `at` and `land` cannot both be set/);
  assert.match(problems(flow({ land: '@nowhere' }))[0], /steps\[1\]\.land: the word anchor/);
  assert.match(problems(flow({ enter: 'none' }))[0], /steps\[1\]\.enter: `enter` belongs to the block.*`at: 0`/);
});

test('validate: the title and the actor on the first frame', () => {
  const { R } = stage(),
    problems = (scene, title) => load.plain(R.blocks.validate({ scenes: [scene, {}, {}], titles: [title || '', '', ''] }));
  assert.deepEqual(problems({ actor: { enter: 0 } }), []);
  assert.deepEqual(problems({ actor: { enter: 'none' } }), [], "an actor may say enter: 'none' for 0");
  assert.deepEqual(problems({ actor: { enter: 'pop' } }), [], "…and enter: 'pop' for the default entrance (a loop video has to ask for it)");
  assert.deepEqual(problems({ actor: { enter: '@start+1' } }), []);
  assert.match(problems({ actor: { enter: 'later' } })[0], /^scene 1 actor\.enter: cannot read the time "later" .*, or 'none' .* \/ 'pop'/);
  assert.deepEqual(problems({}, { text: 'T', at: 0 }), []);
  assert.deepEqual(problems({}, { text: 'T', at: '@start' }), []);
  assert.deepEqual(problems({}, { text: 'T', enter: 'none' }), []);
  assert.match(problems({}, { text: 'T', at: 'soon' })[0], /^scene 1 title\.at: cannot read the time "soon"/);
  assert.match(problems({}, { text: 'T', enter: 'fade' })[0], /^scene 1 title: enter must be 'none' .* or 'pop', got "fade"/);
  // the older shape: the words in `titles: […]`, the scene's own `title: { … }` only places and times them
  assert.deepEqual(problems({ title: { y: 420, at: 0 } }, 'T'), []);
  assert.match(problems({ title: { y: 420, at: 'soon' } }, 'T')[0], /^scene 1 title\.at: cannot read the time "soon"/);
  const one = { text: 'T', at: 'soon' };
  assert.equal(problems({ title: one }, one).length, 1, 'a title that is both (Reel.video folds `title: { text }` into titles) is reported once');
});

test('the catalog documents the three parameters and every block says how long its entrance is', () => {
  const { R } = stage(),
    shared = R.blocks.shared();
  for (const k of ['at', 'land', 'enter', 'stagger', 'title', 'slot', 'box']) assert.ok(shared.params[k], `shared parameter ${k}`);
  assert.match(shared.params.at, /0 or less/);
  assert.match(shared.notes.join('\n'), /\/\/@loop on/);
  assert.match(shared.notes.join('\n'), /intro: false/);
  for (const b of R.blocks.catalog()) {
    assert.ok(b.entrance, `${b.name} has no entrance line`);
    assert.equal(typeof R.blocks.types[b.name].lands, 'function', `${b.name}.lands`);
  }
});

test('short beat: a block’s own default delays shrink with the scene, so a counter reaches its value inside 1.75 s', () => {
  const short = stage({ dur: 1.75 });
  short.S.timeScale = short.R.shortScale(1.75); // what makeScene sets
  const k = 1.75 / 3.5,
    tm = short.timing({ type: 'counter', to: 9 });
  near(tm.T, 1.0 * k, 'the default start');
  near(tm.ev(0.8), tm.T + 0.8 * k, 'a badge after the block');
  near(short.R.blocks.entrance(short.S, { type: 'counter', to: 9 }, 1.5), 1.6 * k, 'land counts back from the shorter count');
  const drawn = short.draw({ type: 'counter', to: 9, label: 'lighter' }, 1.75 - 1 / 24);
  assert.equal(drawn.texts['9'], true, 'the number has reached its value on the last frame of the scene');
  // a full-length scene is timed exactly as before
  const full = stage({ dur: 3.5 });
  full.S.timeScale = 1;
  near(full.timing({ type: 'figure', object: 'sun' }).ev(0.8), 1.8, 'badge at 3.5 s');
  near(full.R.blocks.entrance(full.S, { type: 'counter', to: 9 }, 3), 1.6, 'count at 3.5 s');
});

test('transition: { intro: false } on a scene other than the first fails the build instead of doing nothing', () => {
  const { R } = stage(),
    problems = scenes => load.plain(R.blocks.validate({ scenes, titles: ['', '', ''] }));
  assert.deepEqual(problems([{ transition: { intro: false } }, {}, {}]), [], 'scene 1: the opening wipe');
  const p = problems([{}, { transition: { intro: false } }, { transition: { type: 'cut' } }]);
  assert.equal(p.length, 1);
  assert.match(p[0], /^scene 2 transition: intro: false only switches off the opening wipe of scene 1 .* transition: \{ type: 'cut' \}$/);
});
