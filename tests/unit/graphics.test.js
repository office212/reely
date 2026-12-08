// Stage 18 (modules/graphics.js, styles/realistic.js, engine.js): pins, the `into` cut, one-word captions and the
// waveform in the shot — the pure parts and the build's checks
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('./_load');

const REAL_FILES = ['styles/_hair.js', 'styles/_skin.js', 'styles/_models.js', 'styles/_gltf.js', 'styles/_cast.js', 'styles/_sets.js', 'styles/_grammar.js', 'styles/_acoustics.js', 'styles/realistic.js'];
const R2 = load({ meta: { scenes: 3, sceneDuration: 4 } });
const RR = load({ meta: { scenes: 3, sceneDuration: 4, style: 'realistic' }, files: REAL_FILES });
const G = R2.graphics;
const pinProblems = (R, spec) => {
  const out = [];
  R.graphics.checkPin(spec, m => out.push(m));
  return out;
};

test('pin: a good pin passes; every bad key, text, side and point is one line with what to write', () => {
  assert.deepEqual(pinProblems(R2, { type: 'pin', text: 'the core', to: [540, 900] }), []);
  assert.deepEqual(pinProblems(RR, { type: 'pin', text: 'your skull', to: 'head', side: 'below-left' }), []);
  assert.deepEqual(pinProblems(RR, { type: 'pin', text: 'x', to: { part: 'chest', offset: [0, 0.16, 0.06] } }), []);
  assert.deepEqual(pinProblems(RR, { type: 'pin', text: 'x', to: [0.2, 1.5, 0.1] }), []);
  const bad = pinProblems(R2, { type: 'pin', txt: 'x', to: 'head', side: 'up' });
  assert.ok(bad.some(l => /unknown key 'txt' — did you mean "text"\?/.test(l)), bad.join('\n'));
  assert.ok(bad.some(l => /needs `text`/.test(l)));
  assert.ok(bad.some(l => /side must be auto, left, right/.test(l)));
  assert.ok(bad.some(l => /names a point of a realistic shot, and this video's style draws none — give a point \[x, y\]/.test(l)), 'a 3D anchor in a 2D video');
  assert.ok(pinProblems(RR, { type: 'pin', text: 'x', to: 'hed' }).some(l => /"hed" is not an anchor of the shot — did you mean "head"\?/.test(l)));
  assert.ok(pinProblems(RR, { type: 'pin', text: 'x', to: { part: 'hand', offset: [0, 1] } }).some(l => /offset is \[x, y, z\] in metres/.test(l)));
  assert.ok(pinProblems(R2, { type: 'pin', text: 'x' }).some(l => /needs `to`/.test(l)));
  assert.ok(pinProblems(R2, { type: 'pin', text: 'x', to: [1, 2], size: 400 }).some(l => /size is the label's type size in px, 30–120/.test(l)));
});

test('pin: the label sits beside the point and stays inside its box; the leader leaves the label at its edge', () => {
  const box = { x: 120, y: 540, w: 840, h: 790 };
  // above-right of a point in the middle
  const [x, y] = G.labelAt({ x: 540, y: 900 }, 'above-right', {}, box, 300, 70);
  assert.ok(x > 540 && y < 900, `above-right: ${x}, ${y}`);
  // a point near the right edge: the label is held inside the box
  const [x2, y2] = G.labelAt({ x: 950, y: 560 }, 'above-right', {}, box, 300, 70);
  assert.ok(x2 + 150 <= box.x + box.w + 1e-9 && y2 - 35 >= box.y - 1e-9, `kept inside: ${x2}, ${y2}`);
  // an explicit offset wins over the side
  const [x3, y3] = G.labelAt({ x: 500, y: 800 }, 'above-right', { offset: [-100, 120] }, box, 200, 60);
  assert.deepEqual([x3, y3], [400, 920]);
  // the edge point lies on the label's box (grown by g), on the line toward the point
  const lb = { x: 100, y: 100, w: 200, h: 100 },
    [ex, ey] = G.edge(lb, 600, 150, 8);
  assert.ok(Math.abs(ex - 308) < 1e-9 && Math.abs(ey - 150) < 1e-9, `${ex}, ${ey}`);
  // a point inside the box: the line ends on the point itself
  assert.deepEqual(load.plain(G.edge(lb, 210, 160, 8)), [210, 160]);
});

test('into: the cut is checked — its keys, scene 1, the target, a shot to fly through', () => {
  const v = sc => load.plain(RR.validate({ scenes: sc }, { meta: { style: 'realistic' } })).filter(l => /transition into/.test(l));
  const shot = { subject: { object: 'man' }, camera: { size: 'medium' } };
  assert.deepEqual(v([{ shot }, { transition: { type: 'into', target: 'head', duration: 1.2 } }]), []);
  assert.deepEqual(v([{ shot }, { transition: { type: 'into' } }]), [], 'the target defaults to the head');
  assert.ok(v([{ shot }, { transition: { type: 'into', tagret: 'head' } }]).some(l => /has no key "tagret" — did you mean "target"\?/.test(l)));
  assert.ok(v([{ transition: { type: 'into' } }, {}]).some(l => /scene 1 has none/.test(l)));
  assert.ok(v([{ shot }, { transition: { type: 'into', target: 'nose' } }]).some(l => /\.target: "nose" is not an anchor of the shot/.test(l)));
  assert.ok(v([{}, { transition: { type: 'into', target: 'head' } }]).some(l => /that scene has no `shot`/.test(l)));
  assert.ok(v([{ shot: { set: 'snow' } }, { transition: { type: 'into', target: 'head' } }]).some(l => /has no subject/.test(l)));
  assert.ok(v([{ shot }, { transition: { type: 'into', stop: -1 } }]).some(l => /\.stop: how close the camera comes/.test(l)));
  // a 2D video: the target is a layout mark
  const v2 = sc => load.plain(R2.validate({ scenes: sc }, { meta: { style: 'flat' } })).filter(l => /transition into/.test(l));
  assert.deepEqual(v2([{}, { transition: { type: 'into', target: 'figure' } }]), []);
  assert.ok(typeof R2.transitions.into === 'function' && R2.transitions.into.moves && R2.transitions.into.holdTitle, 'a moving cut that holds the title');
});

test("captions: 'word' is folded into { mode: 'word' }; a bad mode or key says what to write", () => {
  const R = load({ meta: { scenes: 1, sceneDuration: 4 } });
  const video = { captionStyle: 'word', scenes: [{ title: 'x' }] };
  R.video(video);
  assert.deepEqual(load.plain(R._video.captionStyle), { mode: 'word' });
  const probs = v => load.plain(R2.validate(v, { meta: {} })).filter(l => /captionStyle/.test(l));
  assert.ok(probs({ captionStyle: 'wrod', scenes: [{}] }).some(l => /did you mean "word"\?/.test(l)));
  assert.ok(probs({ captionStyle: { mode: 'words' }, scenes: [{}] }).some(l => /captionStyle.mode: "words" — 'word'/.test(l)));
  assert.ok(probs({ captionStyle: { mode: 'word', sise: 90 }, scenes: [{}] }).some(l => /unknown key 'sise' — did you mean "size"\?/.test(l)));
  assert.deepEqual(probs({ captionStyle: { mode: 'word', size: 100, upper: true }, scenes: [{}] }), []);
  assert.deepEqual(probs({ captionStyle: { chip: '#000' }, scenes: [{}] }), [], 'the chip captions keep their own options');
});

test('captions: one word at a time — stars mark emphasis across words, punctuation is dropped, ? and ! stay', () => {
  const words = R2.type.words([['The', 0, 0.2], ['*burning', 0.3, 0.6], ['hot*', 0.6, 0.8], ['gas,', 0.9, 1.1], ['right?', 1.2, 1.5], ['"Yes."', 1.6, 1.8]]);
  const L = load.plain(R2.type.wordList(words));
  assert.deepEqual(L.map(w => w.text), ['The', 'burning', 'hot', 'gas', 'right?', 'Yes']);
  assert.deepEqual(L.map(w => w.em), [false, true, true, false, false, false]);
  // a word shows 0.06 s before it is said, but never before the word before it is half over
  const S = load.plain(R2.type.wordList(R2.type.words([['is', 1.245, 1.402], ['a', 1.402, 1.468], ['ball', 1.468, 1.788]])));
  assert.deepEqual(S.map(w => +(w.t0 - w.on).toFixed(4)), [0.06, 0.0393, 0.0165]);
});

test('waveform: the shot sentence and object are read, and checked', () => {
  const p = RR.real.parse('man in the studio, a glowing waveform, medium');
  assert.deepEqual(load.plain(p.unknown), []);
  assert.deepEqual(load.plain(p.shot.graphics), [{ type: 'waveform' }]);
  const st = RR.styles.realistic,
    probs = sc => load.plain(st.validate({ scenes: sc }));
  assert.deepEqual(probs([{ say: 'hello there', shot: { subject: 'man', graphics: [{ type: 'waveform', at: 'front', width: 0.5, from: 1 }] } }]), []);
  const bad = probs([{ shot: { subject: 'man', graphics: [{ type: 'wavefrom' }, { type: 'waveform', hieght: 2, at: 'up', glow: 9, audio: 'music' }] } }]);
  assert.ok(bad.some(l => /type "wavefrom" is not a graphic of the shot — did you mean "waveform"\?/.test(l)), bad.join('\n'));
  assert.ok(bad.some(l => /unknown key 'hieght' — did you mean "height"\?/.test(l)));
  assert.ok(bad.some(l => /\.at: 'front', 'beside', 'above' or a point/.test(l)));
  assert.ok(bad.some(l => /\.glow: how bright it glows, 0…4/.test(l)));
  assert.ok(bad.some(l => /\.audio: 'voice'/.test(l)));
});

test('the anchors: names, a subject and a part, a point — and the problem with anything else', () => {
  const P = RR.real.anchorProblem;
  for (const ok of ['head', 'eye', 'hand', 'left hand', 'feet', 'waveform', 'head 2', [0, 1.5, 0], { subject: 1, part: 'head' }, { part: 'chest', offset: [0, 0.1, 0] }]) assert.equal(P(ok), '', JSON.stringify(ok));
  assert.match(P('nose'), /not an anchor of the shot/);
  assert.match(P([1, 2]), /a 3D anchor is a name/);
  assert.match(P({ subject: -1, part: 'head' }), /subject is the subject's number from 0/);
  assert.deepEqual(Object.keys(RR.real.ANCHORS), Object.keys(R2.graphics.ANCHORS), 'the realistic style reads the module’s list');
});
