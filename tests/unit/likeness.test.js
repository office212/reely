/**
 * likeness.test.js — stage 24's pure parts in styles/_cast.js: a likeness under a person's written options
 * (withLikeness: the written options win, a hair style keeps the measured colour, a shape key the others), the face's
 * shape (shapeOf, shapeMove: wider cheeks, a squarer jaw, a longer nose and chin; the back of the head and the eyes stay)
 * and the build-time checks (a likeness asked for without one on the page, on the stylized body, a shape out of range).
 * Run with `reely selftest likeness` (or `node --test tests/unit/likeness.test.js`).
 */
'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  load = require('./_load');

const box = load.context({ files: ['styles/_models.js', 'styles/_gltf.js', 'styles/_cast.js'] }),
  C = box.Reel.real.cast;
const L = { file: 'me.likeness.json', digest: 'd', options: { tone: 'brown', eyes: 'green', hair: { style: 'bob', color: 'blonde' }, shape: { width: 0.6, jaw: 0.4, nose: -0.2, length: 0.3 } } };

test('a likeness goes under the written options, which win', () => {
  assert.deepEqual(load.plain(C.withLikeness({ seed: 2 }, L)), { seed: 2 }, 'without likeness: the options as they are');
  const o = load.plain(C.withLikeness({ likeness: true, seed: 2 }, L));
  assert.equal(o.tone, 'brown');
  assert.equal(o.eyes, 'green');
  assert.deepEqual(o.hair, { style: 'bob', color: 'blonde' });
  assert.deepEqual(o.shape, L.options.shape);
  const w = load.plain(C.withLikeness({ likeness: true, tone: 'deep', hair: 'bun', shape: { width: -0.5 } }, L));
  assert.equal(w.tone, 'deep', 'a written tone wins');
  assert.deepEqual(w.hair, { style: 'bun', color: 'blonde' }, 'a written hair style keeps the measured colour');
  assert.deepEqual(w.shape, { width: -0.5, jaw: 0.4, nose: -0.2, length: 0.3 }, 'a written shape key wins, the others stay');
  assert.deepEqual(load.plain(C.withLikeness({ likeness: true, hair: { color: 'red' } }, L)).hair, { style: 'bob', color: 'red' });
  assert.deepEqual(load.plain(C.withLikeness({ likeness: true }, null)), { likeness: true }, 'no likeness on the page: nothing changes');
  // the spec follows: the measured tone, the hair's colour and style, the eyes
  const sp = C.humanSpec('woman', C.withLikeness({ likeness: true }, L));
  assert.equal(sp.skin, C.TONES.brown);
  assert.equal(sp.eyes, C.EYES.green);
  assert.equal(sp.hair.style, 'bob');
  assert.equal(sp.hair.color, C.HAIR.blonde);
});

test('the shape moves the face, and only the face', () => {
  assert.equal(C.shapeOf(null), null);
  assert.equal(C.shapeOf({ width: 0 }), null, 'a shape of zeros moves nothing');
  assert.deepEqual(load.plain(C.shapeOf({ width: 3, nose: -0.25 })), { width: 1, jaw: 0, nose: -0.25, length: 0 }, 'clamped to −1…1');
  const S = C.shapeOf({ width: 1, jaw: 1, nose: 1, length: 1 });
  const cheek = C.shapeMove(S, 1, -0.3, -0.2),
    cheekL = C.shapeMove(S, -1, -0.3, -0.2);
  assert.ok(cheek[0] > 0.003 && cheekL[0] < -0.003, `the cheekbones move out on both sides: ${cheek} ${cheekL}`);
  assert.ok(C.shapeMove(S, 0.9, -1.4, -0.4)[0] > C.shapeMove(C.shapeOf({ width: 1 }), 0.9, -1.4, -0.4)[0], 'the jaw widens with jaw');
  assert.ok(C.shapeMove(S, 0, -0.68, 0.3)[1] < -0.003, "the nose's base moves down: a longer nose");
  assert.ok(C.shapeMove(S, 0, -1.85, -0.1)[1] < -0.005, 'the chin moves down: a longer face');
  assert.deepEqual(load.plain(C.shapeMove(S, 0.8, 0.2, -2.4)), [0, 0, 0], 'the back of the head stays');
  assert.ok(Math.abs(C.shapeMove(S, 0.5, 0, 0)[1]) < 1e-4, 'the eyes stay at their height');
  const N = C.shapeMove(C.shapeOf({ width: -1, jaw: -1, nose: -1, length: -1 }), 1, -1.85, -0.2);
  assert.ok(N[1] > 0, 'a negative length lifts the chin');
  // the complexion carries the shape; the shape survives `complexion: false`
  const sp = C.humanSpec('man', {});
  assert.deepEqual(load.plain(C.complexionOf(sp, { shape: { jaw: 0.5 } }, 3).shape), { width: 0, jaw: 0.5, nose: 0, length: 0 });
  const off = C.complexionOf(sp, { complexion: false, shape: { nose: 1 } }, 3);
  assert.ok(!off.on && off.shape && C.complexionAt(off, 0, -0.68, 0.3, 0).move[1] < 0, 'complexion: false keeps the shape');
  assert.deepEqual(load.plain(C.complexionAt(C.complexionOf(sp, { complexion: false }, 3), 0, -0.68, 0.3, 0).move), [0, 0, 0]);
});

test('the build checks a likeness and a shape', () => {
  const v = (o, name = 'woman') => load.plain(C.validate({ object: name, options: o }, { say: '' }, 'scene 1 shot'));
  box.__LIKENESS__ = undefined;
  assert.match(v({ likeness: true }).join('\n'), /carries no likeness — add {2}\/\/@likeness/);
  box.__LIKENESS__ = L;
  try {
    assert.deepEqual(v({ likeness: true }), []);
    assert.deepEqual(v({ likeness: 'me.likeness.json' }), []);
    assert.match(v({ likeness: 'other.likeness.json' }).join('\n'), /one likeness per video/);
    assert.match(v({ likeness: 'me' }).join('\n'), /true \(the video's \/\/@likeness\) or its file's name/);
    assert.match(v({ likeness: true, base: 'stylized' }, 'man').join('\n'), /not on the stylized body/);
  } finally {
    box.__LIKENESS__ = undefined;
  }
  assert.deepEqual(v({ shape: { width: 0.5, jaw: -1 } }), []);
  assert.match(v({ shape: { width: 2 } }).join('\n'), /options\.shape\.width — a number −1…1/);
  assert.match(v({ shape: { chin: 0.2 } }).join('\n'), /a shape takes width, jaw, nose, length/);
  assert.match(v({ shape: 0.4 }).join('\n'), /options\.shape — \{ width, jaw, nose, length \}/);
  assert.match(v({ shape: { width: 0.2 }, base: 'makehuman' }).join('\n'), /the Vitruvian body only/);
});
