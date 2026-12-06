'use strict';
// Pixelify Sans draws its "fi" / "fl" ligature as an "A" ("fish" read "Ash"): the engine breaks the ligature in that
// face only (a zero-width non-joiner after the f), every other face keeps its text as written.
const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('./_load');

test('the pixel face gets a non-joiner after f before i, l or f; other faces and other text are untouched', () => {
  const Reel = load({ meta: { scenes: 1, sceneDuration: 4 } });
  const px = { font: '700 64px "Pixelify Sans", sans-serif' };
  assert.equal(Reel.unligate(px, 'fish fly off'), 'f‌ish f‌ly of‌f');
  assert.equal(Reel.unligate(px, 'sofa'), 'sofa');
  assert.equal(Reel.unligate({ font: '700 64px "Fraunces"' }, 'fish'), 'fish');
  assert.equal(Reel.unligate(px, 42), 42);
});
