/**
 * kinetic.test.js — modules/kinetic.js without a browser: the line fitter (every word on one line, in order, inside the
 * box; a sentence end turns the page; emphasis is larger), the landing times (lead, the grid, never backwards), the act
 * rules (greeting → wave, question → think, a list counted off, an explicit fallback where a style has no count poses),
 * the viseme mapping (level and centroid → closed / open / wide / round; the letters without audio), the stress measure,
 * the scene key folded into a block, and every bad spec as one build line.
 * Run with `reely selftest kinetic` (or `node --test tests/unit/kinetic.test.js`).
 */
'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  load = require('./_load');

const R = load({ files: ['styles/_kit.js', 'styles/flat.js'] }),
  K = R.kinetic;
const words = list => list.map(([w, t0, t1]) => ({ w, t0, t1 }));
const mono = (str, size) => str.length * size * 0.55; // a monospace stand-in for measureText

test('fit: every word on exactly one line, in order, inside the box; a sentence end turns the page', () => {
  const items = 'Ice is lighter than water. So it floats on top of the sea, every time.'.split(' ').map(text => ({ text, scale: 1 })),
    box = { x: 120, y: 540, w: 840, h: 790 },
    F = K.fit(items, box, {}, mono);
  const seen = [];
  for (const pg of F.pages) {
    let h = 0;
    for (const ln of pg.lines) {
      seen.push(...ln.items);
      h += ln.h;
      assert.ok(ln.w <= box.w + 0.5, `a line is ${ln.w} px wide in a ${box.w} px box`);
    }
    assert.ok(h <= box.h + 0.5, `a page is ${h} px tall in a ${box.h} px box`);
  }
  assert.deepEqual(
    seen,
    items.map((_, n) => n),
  );
  assert.equal(F.pages[0].lines.flatMap(l => l.items).pop(), 4, 'the first page ends at "water."');
  assert.ok(F.size <= 150 && F.size >= 56, `size ${F.size}`);
  const at = K.place(items, box, F, mono);
  for (const p of at) assert.ok(p.x - p.w / 2 >= box.x - 0.5 && p.x + p.w / 2 <= box.x + box.w + 0.5, 'placed inside the box');
});

test('fit: no widow page — two words the height turned to take the line before them', () => {
  const items = 'Back at the hive, she passes the nectar mouth to mouth, and enzymes begin splitting the sugar.'.split(' ').map(text => ({ text, scale: text === 'enzymes' ? 1.3 : 1 })),
    box = { x: 120, y: 540, w: 840, h: 600 },
    F = K.fit(items, box, {}, mono),
    text = pg => load.plain(pg.lines.map(l => l.items.map(i => items[i].text).join(' ')));
  assert.deepEqual(text(F.pages[F.pages.length - 1]), ['splitting', 'the sugar.']);
  F.pages.forEach((pg, p) => {
    const prev = p && F.pages[p - 1].lines.flatMap(l => l.items).pop();
    if (p && pg.lines.length === 1 && pg.lines[0].items.length <= 2) assert.ok(/[.!?]$/.test(items[prev].text), `a widow page: ${text(pg)}`);
    assert.ok(pg.h <= box.h + 0.5, `page ${p} is ${pg.h} px tall`);
  });
  // a sentence end still turns the page, however short what follows is
  const two = 'The water is gone. Honey.'.split(' ').map(t => ({ text: t, scale: 1 })),
    tx = pg => load.plain(pg.lines.map(l => l.items.map(i => two[i].text).join(' '))),
    G = K.fit(two, box, {}, mono);
  assert.deepEqual(load.plain(G.pages.map(tx)), [['The water', 'is gone.'], ['Honey.']]);
});

test('fit: a word too wide shrinks the type; an emphasised word is larger; stack lines fill the width', () => {
  const box = { x: 0, y: 0, w: 600, h: 800 },
    long = K.fit([{ text: 'incomprehensibilities', scale: 1 }], box, { size: 150 }, mono);
  assert.ok(mono('incomprehensibilities', long.size) <= 600 || long.size === 56, `shrunk to ${long.size}`);
  // a word wider than the box even at the smallest size is set smaller on its own, and still lands inside the box
  for (const mode of ['flow', 'stack']) {
    const its = [{ text: 'so', scale: 1 }, { text: 'supercalifragilisticexpialidocious', scale: K.EM }],
      W = K.fit(its, box, { mode }, mono),
      pl = K.place(its, box, W, mono);
    assert.equal(W.size, 56, mode);
    for (const pg of W.pages) for (const ln of pg.lines) assert.ok(ln.w <= box.w + 0.5, `${mode}: a line ${ln.w} px wide`);
    assert.ok(pl[1].w <= box.w + 0.5 && pl[1].x - pl[1].w / 2 >= box.x - 0.5, `${mode}: the long word is ${pl[1].w} px wide`);
    assert.equal(pl[0].size, mode === 'flow' ? 56 : pl[0].size, `${mode}: the short word keeps its size`);
  }
  const items = [
      { text: 'so', scale: 1 },
      { text: 'big', scale: K.EM },
    ],
    F = K.fit(items, box, { size: 100 }, mono),
    at = K.place(items, box, F, mono);
  assert.ok(at[1].size > at[0].size * 1.2, 'the emphasised word is set larger');
  const S = K.fit(
    'one two three four five'.split(' ').map(text => ({ text, scale: 1 })),
    box,
    { mode: 'stack' },
    mono,
  );
  for (const pg of S.pages) for (const ln of pg.lines) assert.ok(ln.size >= S.size && ln.w <= box.w + 0.5 && ln.items.length <= 3);
});

test('landTimes: a hair before the word, onto the grid within the word, never backwards', () => {
  const ws = [
    { t0: 1, t1: 1.3 },
    { t0: 1.32, t1: 1.6 },
    { t0: 2, t1: 2.4 },
  ];
  assert.deepEqual(load.plain(K.landTimes(ws).map(x => +x.toFixed(3))), [0.95, 1.27, 1.95]);
  const grid = t => Math.round(t * 2) / 2; // half-second lines
  assert.deepEqual(
    load.plain(K.landTimes(ws, grid).map(x => +x.toFixed(3))),
    [1, 1.27, 2],
    'snapped to the nearest line where it lies within the word (1.5 is 0.18 s after the second: not taken)',
  );
  // a line too far from the word is not taken; a landing before the one before it is held
  assert.deepEqual(
    load.plain(
      K.landTimes(
        [
          { t0: 1, t1: 1.05 },
          { t0: 1.02, t1: 1.1 },
        ],
        () => 0,
      ).map(x => +x.toFixed(3)),
    ),
    [0.95, 0.97],
  );
});

test('marked: *a span* of emphasis across words, stars stripped', () => {
  const m = K.marked(
    words([
      ['the', 0, 1],
      ['*tiny', 1, 2],
      ['molecules*,', 2, 3],
      ['here', 3, 4],
      ['*float*', 4, 5],
    ]),
  );
  assert.deepEqual(load.plain(m.map(w => [w.text, w.em])), [
    ['the', false],
    ['tiny', true],
    ['molecules,', true],
    ['here', false],
    ['float', true],
  ]);
});

test('act: greeting waves, a question thinks, a list is counted, back to idle; the rules are data', () => {
  const poses = Object.keys(R.POSES),
    ws = words([
      ['Hello', 0.9, 1.2],
      ['there!', 1.25, 1.6],
      ['Why', 2.0, 2.2],
      ['does', 2.25, 2.4],
      ['ice', 2.45, 2.7],
      ['float?', 2.75, 3.2],
      ['Look', 3.6, 3.8],
      ['at', 3.85, 3.9],
      ['red,', 4.0, 4.3],
      ['green,', 4.4, 4.7],
      ['and', 5.0, 5.1],
      ['blue.', 5.2, 5.6],
    ]);
  const tr = load.plain(K.act(ws, poses));
  assert.deepEqual(tr[0], [0, 'idle']);
  const at = p => (tr.find(x => x[1] === p) || [])[0];
  assert.equal(at('wave'), 0.65, 'the greeting waves 0.25 s before "Hello"');
  assert.ok(at('think') >= 1.75 && at('think') < 2.75, 'the question thinks');
  assert.deepEqual(
    tr.filter(x => /^count/.test(x[1])).map(x => x[1]),
    ['count1', 'count2', 'count3'],
    'red, green and blue are counted off',
  );
  assert.equal(tr[tr.length - 1][1], 'idle', 'and the actor rests after');
  for (let n = 1; n < tr.length; n++) assert.ok(tr[n][0] > tr[n - 1][0], 'times rise');
  // a style without counting poses points instead
  const plain = K.act(ws, ['idle', 'think', 'point', 'wow', 'wave', 'cheer', 'sleepy']);
  assert.ok(!plain.some(x => /^count/.test(x[1])) && plain.some(x => x[1] === 'point'));
  // an exclamation is a wow; "you" points; the same input gives the same track
  const ex = K.act(
    words([
      ['That', 0.9, 1.1],
      ['is', 1.1, 1.2],
      ['huge!', 1.25, 1.7],
      ['You', 2.6, 2.8],
      ['saw', 2.8, 3.0],
      ['it.', 3.0, 3.3],
    ]),
    poses,
  );
  assert.deepEqual(load.plain(ex.map(x => x[1])), ['idle', 'wow', 'point', 'idle']);
  assert.deepEqual(load.plain(K.act(ws, poses)), tr);
  assert.ok(Array.isArray(K.ACT.rules) && K.ACT.rules.every(r => r.id && (r.pose || r.poses)));
});

test('visemes: level and centroid → closed / round / wide / open; the letters without audio', () => {
  assert.equal(K.visemeOf(0.02, 1500).shape, 'closed');
  assert.equal(K.visemeOf(0.6, 700).shape, 'round');
  assert.equal(K.visemeOf(0.6, 3200).shape, 'wide');
  assert.equal(K.visemeOf(0.6, 1600).shape, 'open');
  assert.ok(K.visemeOf(0.9, 1600).open > K.visemeOf(0.3, 1600).open, 'louder opens wider');
  const ws = words([
    ['map', 1, 1.3],
    ['zoo', 1.5, 1.8],
  ]);
  assert.equal(K.visemeLetters(ws, 0.5), null, 'silent before the words');
  assert.equal(K.visemeLetters(ws, 1.05).shape, 'closed', 'm closes the lips');
  assert.equal(K.visemeLetters(ws, 1.15).shape, 'open', 'a opens');
  assert.equal(K.visemeLetters(ws, 1.7).shape, 'round', 'o rounds');
  assert.deepEqual(
    load.plain(
      K.speaking(
        words([
          ['a', 0, 1],
          ['b', 1.2, 2],
          ['c', 3, 4],
        ]),
      ),
    ),
    [
      [0, 2],
      [3, 4],
    ],
  );
  // the engine's helpers: the pose mouth nearest a viseme, nothing while silent
  assert.equal(R.mouthName({ shape: 'round', open: 0.5 }), 'o');
  assert.equal(R.mouthName({ shape: 'closed', open: 0 }), 'flat');
  assert.equal(R.mouthName(null), null);
  assert.equal(R.talking(), null);
});

test('stress: a word much louder than the median, in the loudest fifth', () => {
  const amp = new Array(500).fill(0);
  const ws = words([
    ['a', 0, 0.5],
    ['b', 0.6, 1],
    ['c', 1.1, 1.5],
    ['d', 1.6, 2],
    ['e', 2.1, 2.5],
  ]);
  ws.forEach((w, n) => {
    for (let k = Math.round(w.t0 * 100); k < Math.round(w.t1 * 100); k++) amp[k] = n === 3 ? 95 : 50;
  });
  assert.deepEqual(load.plain(K.stressOf(ws, { hop: 0.01, amp }, 0)), [false, false, false, true, false]);
  assert.deepEqual(load.plain(K.stressOf(ws, null, 0)), [false, false, false, false, false], 'no audio: no stress');
});

test('the scene key folds into a block; bad specs are one line each', () => {
  const R2 = load({ files: ['styles/_kit.js', 'styles/flat.js'] });
  const v = R2.video({
    scenes: [
      { bg: 'day', title: 'x', kinetic: 'slam' },
      { bg: 'day', title: 'y', block: { type: 'figure', object: 'sun' }, kinetic: { style: 'wave', slot: 'top' } },
    ],
  });
  assert.deepEqual(load.plain(v.scenes[0].blocks), [{ type: 'kinetic', style: 'slam' }]);
  assert.equal(v.scenes[0].kinetic, undefined);
  assert.deepEqual(load.plain(v.scenes[1].blocks.map(b => b.type)), ['figure', 'kinetic']);
  const probs = [];
  K.check({ type: 'kinetic', style: 'bounce', at: '@x', beat: 'quarter', emphasis: 'float', colour: 'red', size: 12 }, m => probs.push(m));
  assert.equal(probs.length, 6, probs.join('\n'));
  assert.ok(probs.some(p => /style 'bounce' is not a kinetic style — use 'pop'/.test(p)));
  assert.ok(probs.some(p => /`at`: kinetic type is timed by its words/.test(p)));
  assert.ok(probs.some(p => /unknown key 'colour'/.test(p)));
  // no narration: the build says what to run
  const out = R2.validate(v).join('\n');
  assert.match(out, /scene 1: kinetic type sets the words the scene says, and it has no `say`/);
});

test('fit: an emphasised word that joins a line late never makes a page taller than the box; the motion has its room', () => {
  const say = 'Under every street runs a web of pipes, kept full day and night.'.split(' ');
  for (const mode of ['flow', 'stack'])
    for (const em of say.map((_, n) => n))
      for (const box of [
        { x: 120, y: 540, w: 840, h: 790 },
        { x: 120, y: 540, w: 840, h: 560 },
        { x: 360, y: 270, w: 1200, h: 590 },
        { x: 120, y: 262, w: 840, h: 556 },
        { x: 120, y: 540, w: 400, h: 300 },
      ])
        for (const k of [0.45, 0.55, 0.68])
          for (const style of ['wave', 'slam', 'pop']) {
            const items = say.map((text, n) => ({ text, scale: n === em ? K.EM : 1, em: n === em })),
              meas = (str, size) => str.length * size * k,
              pad = K.envelope(style, items),
              F = K.fit(items, box, { mode, pad }, meas),
              at = K.place(items, box, F, meas),
              env = typeof pad === 'function' ? pad(F.size) : pad;
            assert.deepEqual(
              load.plain(F.pages.flatMap(p => p.lines.flatMap(l => l.items))),
              items.map((_, n) => n),
            );
            for (const pg of F.pages) assert.ok(pg.h <= box.h + 0.5, `${mode} ${style} em ${em}: a page ${pg.h} px tall in ${box.h}`);
            // a word's own box is 1.14 × its size about its centre; the envelope moves it up and down
            for (const p of at) {
              assert.ok(p.y - p.size * 0.57 - env >= box.y - 0.5, `${mode} ${style} em ${em} k ${k}: ${p.y - p.size * 0.57 - env} above ${box.y}`);
              assert.ok(p.y + p.size * 0.57 + env <= box.y + box.h + 0.5, `${mode} ${style} em ${em}: below the box`);
            }
          }
});

test('fit: a layout that fitted is left as the breaker made it', () => {
  const items = 'Ice is lighter than water. So it floats on top of the sea, every time.'.split(' ').map(text => ({ text, scale: 1 })),
    box = { x: 120, y: 540, w: 840, h: 790 };
  assert.deepEqual(load.plain(K.fit(items, box, {}, mono)), load.plain(K.fit(items, box, { pad: 0 }, mono)));
  assert.equal(K.envelope('pop', items), 0);
});

test('poster: short lines fill the width, small words are smaller, the page carries the lines already said', () => {
  const say = 'Back at the hive, she passes the nectar mouth to mouth, and enzymes begin splitting the sugar. Honey is born.',
    items = say.split(' ').map(text => {
      const em = text === 'enzymes',
        small = K.SMALLS.has(text.toLowerCase().replace(/[^a-z]/g, ''));
      return { text, em, small, scale: em ? K.EM : small ? K.SMALL : 1 };
    }),
    box = { x: 120, y: 540, w: 840, h: 790 },
    F = K.fit(items, box, { fill: K.FILL }, mono),
    at = K.place(items, box, F, mono),
    lands = items.map((_, n) => 1 + n * 0.3),
    P = K.poster(items, F, box, lands, 0);
  const lines = F.pages.flatMap(pg => pg.lines);
  for (const ln of lines) {
    assert.ok(ln.w <= box.w + 0.5, `a line ${ln.w} px wide in ${box.w}`);
    // a line set no larger than FILL × (one without the emphasised word no larger than it), a line of small words alone
    // at its size, and a line that could grow spans at least 90 % of the width
    const cap = ln.items.every(n => items[n].scale === K.SMALL) ? 1 : ln.items.some(n => items[n].em) ? K.FILL : K.EM;
    assert.ok(ln.size <= F.size * cap + 1e-6, `line size ${ln.size}`);
    if (ln.size < F.size * cap - 1e-6) assert.ok(ln.w >= box.w * 0.9, `a line ${ln.w} px could have filled ${box.w}`);
    const end = items[ln.items[ln.items.length - 1]];
    assert.ok(!(ln.items.length > 1 && end.small && /\w$/.test(end.text)), `a line ends on a small word: ${ln.items.map(n => items[n].text).join(' ')}`);
  }
  assert.ok(lines.some(ln => ln.size > F.size * 1.15), 'a short line is set larger than the base');
  const the = items.findIndex(i => i.text === 'the'),
    hive = items.findIndex(i => i.text === 'hive,');
  if (at[the].line === at[hive].line && at[the].page === at[hive].page) assert.ok(at[the].size < at[hive].size * 0.8, 'a function word is smaller');
  // the window: every state fits the box, ends on its line, and keeps the line before it whenever the two fit
  P.states.forEach((st, c) => {
    let H = 0;
    for (let j = st.a; j <= c; j++) H += P.lines[j].h * st.r[j];
    assert.ok(H <= box.h + 0.5, `state ${c} is ${H} px tall`);
    assert.ok(st.y[st.a] - (P.lines[st.a].h * st.r[st.a]) / 2 >= box.y - 0.5, `state ${c} starts inside the box`);
    if (c > 0 && P.lines[c - 1].h * st.r[c - 1] + P.lines[c].h <= box.h) assert.ok(st.a < c, `state ${c} carries the line before it`);
    for (let j = st.a; j < c; j++)
      if (P.lines[j].sent < P.lines[c].sent) assert.ok(P.lines[j].size * st.r[j] <= P.lines[c].size * K.RECEDE + 1e-6, `line ${j} of state ${c} recedes`);
      else assert.equal(st.r[j], 1, `line ${j} of state ${c}`);
  });
  const second = P.lines.findIndex(l => l.sent === 1);
  assert.ok(second > 0 && P.states[second].a < second, 'the new sentence keeps the last one above it');
  assert.ok(P.states[second].r[second - 1] <= K.RECEDE, 'set smaller: the sentence said');
  // the turn: the old state at the line's first word, the new one TURN seconds later; a line that leaves fades out
  for (let c = 1; c < P.lines.length; c++) {
    const t0 = P.starts[c];
    for (let j = 0; j < c; j++) {
      const a = K.lineAt(P, j, c, t0),
        b = K.lineAt(P, j, c, t0 + K.TURN + 0.01),
        old = P.states[c - 1];
      if (j >= old.a) assert.ok(a && Math.abs(a.y - old.y[j]) < 1e-6 && a.alpha === 1, `line ${j} starts where it was`);
      if (j >= P.states[c].a) assert.ok(b && Math.abs(b.y - P.states[c].y[j]) < 1e-6 && !b.moving, `line ${j} settles`);
      else assert.equal(b, null, `line ${j} has left by the end of the turn`);
    }
  }
});
