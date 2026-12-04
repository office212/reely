/**
 * loop.test.js — modules/loop.js: phases that close over the video, and what record.py's scene cache must know in a loop
 * (scene 1 is cut into from the last scene). Run with `reely selftest loop` (or `node --test tests/unit/loop.test.js`).
 */
'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  load = require('./_load');

const STYLE = ['styles/_kit.js', 'styles/flat.js'];
function boot(meta, scenes) {
  const R = load({ meta: Object.assign({ title: 'L', style: 'flat', scenes: scenes.length, sceneDuration: 2 }, meta), files: STYLE });
  R.video({ scenes });
  return R;
}
const three = last => [{ bg: 'day', title: 'One' }, { bg: 'cool', title: 'Two' }, { bg: 'warm', title: last }];

test('Reel.loop.phase closes over the video', () => {
  const R = boot({ loop: 'on' }, three('Three'));
  assert.equal(R.loop.phase(0, 2), 0);
  assert.equal(R.loop.phase(R.DURATION, 2), 0);
  assert.ok(Math.abs(R.loop.phase(R.DURATION / 4, 2) - 0.5) < 1e-12);
  assert.throws(() => R.loop.phase(1, 1.5), /whole cycles/);
});

test("in a loop scene 1's fingerprint carries the last scene: an edit there re-records the wrap", () => {
  const a = boot({ loop: 'on' }, three('Three')),
    b = boot({ loop: 'on' }, three('Three, again'));
  assert.notEqual(a.loop.fingerprint(0), b.loop.fingerprint(0), 'scene 1 changes with the last scene');
  assert.equal(a.loop.fingerprint(1), '', 'the other scenes do not');
  assert.equal(boot({}, three('Three')).loop.fingerprint(0), '', 'outside a loop nothing is added: the caches stay valid');
  assert.equal(boot({ loop: 'on' }, [{ bg: 'day', title: 'Alone' }]).loop.fingerprint(0), '', 'a one-scene loop has no cut into it');
});
