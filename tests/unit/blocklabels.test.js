/**
 * blocklabels.test.js — labels that stay inside their block's box (blocks.js): a zoom's label under its off-centre lens
 * fits the room either side of the lens; a graph's value label over its first or last point / bar slides back into the
 * box instead of overflowing it; two or three bars are wider than four or more. Drawn for real onto a canvas that only
 * takes notes (text measured at 20 px a character), as tests/unit/frame0.test.js does.
 */
'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  load = require('./_load');

function stage() {
  const R = load({ meta: { scenes: 1, sceneDuration: 6 } }),
    ctx = new Proxy({ font: '', __scale: 1, getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }), measureText: s => ({ width: String(s).length * 20 }) }, { get: (c, k) => (k in c ? c[k] : () => {}), set: (c, k, v) => ((c[k] = v), true) });
  const fills = [];
  const S = {
    i: 0, t: 5, T: 5, dur: 6,
    stage: R.ZONES.stage,
    pal: { list: ['#111111', '#222222', '#333333', '#444444', '#555555', '#666666'], accent: '#ff0000', white: '#ffffff' },
    ink: '#000000',
    at: spec => R.timeOf(0, spec),
    rng: () => R.rng(1),
    paint: { fill: (c, p, q) => fills.push(q), stroke: () => {}, dot: () => {} },
    obj: () => {},
  };
  const draw = spec => {
    S.blocks = [spec];
    fills.length = 0;
    R.qa.items = [];
    R.qa.on = true;
    R.blocks.render(ctx, S);
    R.qa.on = false;
    return { texts: R.qa.items.filter(it => it.kind === 'text'), fills: fills.slice() };
  };
  return { S, draw };
}
const inside = (it, box, what) => assert.ok(it.x >= box.x - 0.5 && it.x + it.w <= box.x + box.w + 0.5, `${what}: “${it.text}” spans ${it.x.toFixed(0)}…${(it.x + it.w).toFixed(0)}, the box ${box.x}…${box.x + box.w}`);

test('zoom: a long label under the lens fits the stage, centred on the lens', () => {
  const { S, draw } = stage(),
    shot = draw({ type: 'zoom', object: 'bulb', at: 0, zoomAt: 0, detail: { object: 'molecule', count: 5 }, label: 'a very great many tiny chemical messengers' });
  const lab = shot.texts.find(it => /messengers/.test(it.text));
  assert.ok(lab, 'the label is drawn');
  inside(lab, S.stage, 'the zoom label');
});

test('graph: the value over the last point or bar stays inside the box; two bars are wider than four', () => {
  const { S, draw } = stage();
  const line = draw({ type: 'graph', kind: 'line', at: 0, data: [{ label: 'a', value: -70 }, { label: 'b', value: -62 }, { label: 'c', value: -58 }, { label: 'd', value: -55 }], unit: ' millivolts', highlight: 3 });
  const vals = line.texts.filter(it => /millivolts/.test(it.text));
  assert.equal(vals.length, 2, 'the two ends are labelled');
  vals.forEach(v => inside(v, S.stage, 'a line value'));
  const bars = draw({ type: 'graph', at: 0, data: [{ label: 'a', value: 1 }, { label: 'b', value: 3 }, { label: 'c', value: 5 }, { label: 'd', value: 7 }], unit: ' thousand' });
  bars.texts.filter(it => /thousand/.test(it.text)).forEach(v => inside(v, S.stage, 'a bar value'));
  const w = shot => shot.fills.filter(q => q.as === 'bar').map(q => q.bar[2]);
  const two = w(draw({ type: 'graph', at: 0, data: [{ label: 'a', value: 80 }, { label: 'b', value: 18 }] })),
    four = w(bars);
  assert.ok(four[0] <= 150, `four bars are 150 px at most: ${four[0]}`);
  assert.ok(two[0] > 200, `two bars are wider: ${two[0]} px`);
});
