/**
 * pacing.test.js — when a block's untimed items land (blocks.js `itemTimes` / `paced` / `itemLands`): a scene whose
 * stagger would land the last item after LAND_BY (55 %) of it lands it by then — on the words that name the items when
 * the say has them, else on a tighter stagger — and a scene that already lands in time keeps its old arithmetic.
 */
'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  load = require('./_load');

function scene(dur, words = []) {
  const R = load({ meta: { scenes: 3, sceneDuration: dur } });
  const S = { i: 0, t: 0, T: 0, dur, stage: R.ZONES.stage, words: words.map(([w, t0, t1]) => ({ w, key: w.toLowerCase(), t0, t1 })), at: spec => R.timeOf(0, spec) };
  return { R, lands: spec => load.plain(R.blocks.itemLands(S, spec)) };
}
const flow = (labels, more) => Object.assign({ type: 'flow', steps: labels.map(l => (typeof l === 'string' ? { label: l } : l)) }, more);
const near = (a, b, what, tol = 1e-4) => assert.ok(Math.abs(a - b) <= tol, `${what}: expected ${b}, got ${a}`);

test('a long scene keeps the stagger it always had (0.8 s apart from the block’s start)', () => {
  const { lands } = scene(9);
  const L = lands(flow(['one', 'two', 'three']));
  [1, 1.8, 2.6].forEach((t, i) => near(L[i].start, t, `item ${i + 1}`));
  assert.ok(L[2].share < 0.55);
});

test('a short scene lands its last untimed item by 55 % of it (the old stagger landed it at 67 %)', () => {
  const { R, lands } = scene(4);
  assert.equal(R.blocks.LAND_BY, 0.55);
  const L = lands(flow(['one', 'two', 'three']));
  near(L[0].start, 1, 'the first item keeps the block’s start');
  near(L[2].lands, 0.55 * 4, 'the last has landed by 55 %');
  assert.ok(L[1].start - L[0].start >= 0.2 - 1e-9, 'never closer than 0.2 s apart');
});

test('an item whose label names a word of the say lands on that word', () => {
  // 6 s: the old stagger (0.8 s) would land the third item at 1 + 1.6 + 0.75 = 3.35 s (56 %)
  const words = [['the', 0.5, 0.6], ['sun', 0.7, 1.0], ['warms', 1.1, 1.4], ['the', 1.5, 1.6], ['leaf', 2.0, 2.2], ['and', 2.3, 2.4], ['vapour', 2.6, 3.0], ['flies', 3.1, 3.4]];
  const { lands } = scene(6, words);
  const L = lands(flow(['sun warms', 'leaf sweats', 'vapour flies']));
  near(L[0].start, 1, 'the first item cannot start before the block');
  near(L[1].lands, 2.0, '“leaf sweats” lands on “leaf”');
  near(L[2].lands, 2.6, '“vapour flies” lands on “vapour”');
  assert.ok(L[2].share <= 0.55);
});

test('a word too late for 55 % is not used: the stagger lands the item in time', () => {
  const words = [['one', 0.5, 0.7], ['two', 0.9, 1.1], ['and', 2, 2.1], ['finally', 3.6, 3.9], ['three', 4.6, 4.9]];
  const { lands } = scene(6, words);
  const L = lands(flow(['one', 'two', 'three']));
  assert.ok(L[2].lands <= 0.55 * 6 + 1e-6, `lands at ${L[2].lands}`);
  assert.ok(Math.abs(L[2].lands - 4.6) > 0.5, 'not on the late word');
});

test('a written stagger, `land` or an item’s own `at` keep what the author wrote', () => {
  const { lands } = scene(4);
  const L = lands(flow(['one', 'two', 'three'], { stagger: 0.6 }));
  near(L[2].start, 2.2, 'stagger 0.6 as written');
  const M = lands(flow(['one', 'two', { label: 'three', at: 3 }]));
  near(M[2].start, 3, 'an item’s own at');
  assert.ok(M[2].share > 0.7, 'it lands late, as written — the checks warn of it');
  assert.equal(lands({ type: 'flow', at: 0, steps: [{ label: 'a' }, { label: 'b' }] }).length, 0, 'a block there from the first frame has nothing to land');
});

test('every block made of items is paced: comparison, cutaway, timeline, graph', () => {
  const { lands } = scene(3.6);
  for (const spec of [
    { type: 'comparison', left: { label: 'a' }, right: { label: 'b' } },
    { type: 'cutaway', layers: [{ label: 'a' }, { label: 'b' }, { label: 'c' }] },
    { type: 'timeline', events: [{ when: 'dawn' }, { when: 'noon' }, { when: 'dusk' }] },
    { type: 'graph', data: [{ label: 'a', value: 1 }, { label: 'b', value: 2 }, { label: 'c', value: 3 }] },
  ]) {
    const L = lands(spec);
    const last = L[L.length - 1];
    assert.ok(last.lands <= 0.55 * 3.6 + 0.05 || last.start - L[L.length - 2].start <= 0.2 + 1e-6, `${spec.type}: lands at ${last.share.toFixed(2)}`);
  }
});
