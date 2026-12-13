/**
 * compose.test.js — blocks.js `compose:`: every composition of the common blocks drawn for real onto a canvas that only
 * takes notes (as tests/unit/blocklabels.test.js does; text measured at 0.52 of its size a character, so a bigger number is wider): its hero (the largest
 * figure or label) at least as large as the block's default layout gives the same spec; every mark inside the safe
 * zone, no label in the button column or outside the rectangle it was given; the same notes on a second draw; the
 * build's refusals (an unknown name, a slot or a box beside it, a composition that does not fit the block); and the list
 * of compositions the same as tools/relayout.py's COMPOSITIONS.
 */
'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('fs'),
  path = require('path'),
  load = require('./_load');

function stage() {
  const R = load({ meta: { scenes: 1, sceneDuration: 6 } }),
    ctx = new Proxy({ font: '', __scale: 1, getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }), measureText(s) {
      return { width: String(s).length * 0.52 * (+(/(\d+(?:\.\d+)?)px/.exec(this.font) || [0, 40])[1]) };
    } }, { get: (c, k) => (k in c ? c[k] : () => {}), set: (c, k, v) => ((c[k] = v), true) });
  const S = {
    i: 0, t: 5, T: 5, dur: 6,
    stage: R.ZONES.stage,
    pal: { list: ['#111111', '#222222', '#333333', '#444444', '#555555', '#666666'], accent: '#ff0000', white: '#ffffff' },
    ink: '#000000',
    at: spec => R.timeOf(0, spec),
    rng: () => R.rng(1),
    paint: { fill: () => {}, stroke: () => {}, dot: () => {} },
    obj: () => {},
  };
  const draw = spec => {
    S.blocks = [spec];
    S._keepout = undefined;
    R.qa.items = [];
    R.qa.on = true;
    R.blocks.render(ctx, S);
    R.qa.on = false;
    return R.qa.items.filter(it => it.kind === 'text' || it.kind === 'figure').map(it => ({ kind: it.kind, text: it.text, box: it.box, x: it.x, y: it.y, w: it.w, h: it.h }));
  };
  return { R, S, draw };
}
const hero = items => Math.max(...items.map(it => it.w * it.h));

// one spec per composition, written the way the delivered videos write them
const SPECS = {
  figure: { type: 'figure', object: 'tree', label: 'a hundred metres tall', note: 'and still it drinks', badge: '?', at: 0 },
  counter: { type: 'counter', to: 384000, unit: 'kilometres away', label: 'and still it pulls', object: 'moon', at: 0 },
  comparison: { type: 'comparison', left: { object: 'bolt', label: 'a tank of sparks', note: 'what we picture' }, right: { object: 'atom', label: 'a chemical spring', note: 'what it is' }, highlight: 'right', at: 0 },
  flow: { type: 'flow', steps: [{ label: 'sun warms', object: 'sun' }, { label: 'leaf sweats', object: 'leaf' }, { label: 'vapour flies', object: 'cloud' }, { label: 'water climbs', object: 'drop' }], at: 0 },
  timeline: { type: 'timeline', events: [{ when: 'dawn', label: 'pores open', object: 'leaf' }, { when: 'noon', label: 'the strongest pull', object: 'sun' }, { when: 'dusk', label: 'pores close' }], at: 0 },
  graph: { type: 'graph', data: [{ label: 'open ocean', value: 0.5 }, { label: 'a usual coast', value: 2 }, { label: 'Fundy', value: 16 }], unit: ' m', highlight: 2, at: 0 },
  zoom: { type: 'zoom', object: 'phone', target: [0.5, 0.4], detail: { object: 'atom', count: 5, arrange: 'ring' }, sourceLabel: 'your screen', label: 'electrons racing home', zoomAt: 0, at: 0 },
};

test('every composition keeps the hero at least as large as the default layout, inside the safe zone', () => {
  const { R, draw } = stage(),
    Z = R.ZONES,
    all = R.blocks.compositions();
  assert.deepEqual(Object.keys(all).sort(), Object.keys(SPECS).sort(), 'a spec here for every block with compositions');
  for (const [type, names] of Object.entries(all))
    for (const name of names) {
      const what = `${type} compose: '${name}'`,
        base = draw(SPECS[type]),
        got = draw(Object.assign({}, SPECS[type], { compose: name }));
      assert.ok(got.length >= base.length, `${what}: every part is drawn (${got.length} marks, the default ${base.length})`);
      assert.ok(hero(got) >= hero(base) * 0.99, `${what}: the hero ${Math.round(hero(got))} px² against the default's ${Math.round(hero(base))}`);
      for (const it of got) {
        const where = `${what}: the ${it.kind} “${it.text || ''}” at x ${it.x.toFixed(0)}…${(it.x + it.w).toFixed(0)}, y ${it.y.toFixed(0)}…${(it.y + it.h).toFixed(0)}`;
        assert.ok(it.x >= Z.safe.x - 0.5 && it.x + it.w <= Z.safe.x + Z.safe.w + 0.5 && it.y >= Z.stage.y - 120 && it.y + it.h <= Z.captions.y + 0.5, `${where} leaves the safe zone or reaches the captions`);
        if (it.kind === 'text') {
          assert.ok(!(it.x + it.w > Z.right.x + 2 && it.y + it.h > Z.right.y + 2), `${where} is in the button column`);
          if (it.box) assert.ok(it.x >= it.box.x - 0.5 && it.x + it.w <= it.box.x + it.box.w + 0.5 && it.y >= it.box.y - 0.5 && it.y + it.h <= it.box.y + it.box.h + 0.5, `${where} leaves its box`);
        }
      }
      assert.deepEqual(draw(Object.assign({}, SPECS[type], { compose: name })), got, `${what}: the same marks on a second draw`);
    }
});

test('a composition moves the marks off the default grid', () => {
  const { R, draw } = stage();
  const cells = items => new Set(items.flatMap(it => {
    const out = [];
    for (let c = Math.floor(it.x / 90); c <= Math.floor((it.x + it.w - 1) / 90); c++) for (let r = Math.floor(it.y / 90); r <= Math.floor((it.y + it.h - 1) / 90); r++) out.push(`${c},${r}`);
    return out;
  }));
  // not the graph: its chart is one figure mark filling the stage in either layout (the rows move its labels only)
  for (const [type, names] of Object.entries(R.blocks.compositions()).filter(([t]) => t !== 'graph'))
    for (const name of names) {
      const a = cells(draw(SPECS[type])),
        b = cells(draw(Object.assign({}, SPECS[type], { compose: name }))),
        shared = [...a].filter(c => b.has(c)).length / new Set([...a, ...b]).size;
      assert.ok(shared < 0.8, `${type} compose: '${name}' shares ${Math.round(shared * 100)} % of its cells with the default layout`);
    }
});

test('the build refuses a composition that is unknown, beside a slot or a box, or does not fit the block', () => {
  const R = load({ meta: { scenes: 1, sceneDuration: 6 } }),
    probs = block => R.blocks.validate({ scenes: [{ block, blocks: [block] }] }).join('\n');
  assert.match(probs({ type: 'figure', object: 'sun', compose: 'heroleft' }), /compose: must be one of 'hero-left' 'hero-right' 'thirds'/);
  assert.match(probs({ type: 'cutaway', layers: [{ label: 'a' }, { label: 'b' }], compose: 'thirds' }), /the cutaway block has no other composition/);
  assert.match(probs({ type: 'figure', object: 'sun', compose: 'thirds', slot: 'top' }), /not with slot: 'top'/);
  assert.match(probs({ type: 'figure', object: 'sun', compose: 'thirds', box: { x: 120, y: 600, w: 500, h: 500 } }), /not with `box`/);
  assert.match(probs({ type: 'counter', to: 3, compose: 'hero-left' }), /needs an `object`/);
  assert.match(probs({ type: 'flow', direction: 'right', steps: [{ label: 'a' }, { label: 'b' }], compose: 'stairs' }), /not with direction: 'right'/);
  assert.match(probs({ type: 'graph', kind: 'line', data: [{ value: 1 }, { value: 2 }], compose: 'rows' }), /not with kind: 'line'/);
  assert.equal(probs({ type: 'figure', object: 'sun', compose: 'thirds', slot: 'full' }), '');
});

test("tools/relayout.py proposes exactly blocks.js's compositions", () => {
  const R = load({ meta: { scenes: 1, sceneDuration: 6 } }),
    py = fs.readFileSync(path.join(__dirname, '..', '..', 'tools', 'relayout.py'), 'utf8'),
    table = /COMPOSITIONS = \{([\s\S]*?)\n\}/.exec(py)[1],
    got = {};
  for (const m of table.matchAll(/"(\w+)": \[([^\]]*)\]/g)) got[m[1]] = [...m[2].matchAll(/\("([\w-]+)"/g)].map(x => x[1]);
  assert.deepEqual(got, load.plain(R.blocks.compositions()));
});
