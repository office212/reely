/**
 * captions.test.js — the captions' colours and groups without a browser (engine.js captionColors, wordGroups): in every
 * 2D style's own caption chip a word that is said, being said or not yet said reads at 4.5 : 1 or better (the chip is
 * translucent: against the chip over a white and over a black picture), the unsaid word is still visibly dimmer, and a
 * colour that already reads is not touched; phrase captions group two or three words, never across a comma or a
 * sentence end, and leave no word alone that the group before it could share; the captionStyle checks are one line each.
 * Run with `reely selftest captions` (or `node --test tests/unit/captions.test.js`).
 */
'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('fs'),
  path = require('path'),
  load = require('./_load');

const ROOT = path.resolve(__dirname, '..', '..'),
  FROZEN = ['realistic', 'three3d', 'space'],
  STYLES = fs
    .readdirSync(path.join(ROOT, 'styles'))
    .filter(f => f.endsWith('.js') && f[0] !== '_')
    .map(f => f.slice(0, -3))
    .filter(s => !FROZEN.includes(s));

test('the chip: every word keeps 4.5 : 1 in every style, and the unsaid word is still the dimmer one', () => {
  assert.ok(STYLES.length >= 15, `the styles: ${STYLES}`);
  for (const id of STYLES) {
    const R = load({ files: ['styles/_kit.js', `styles/${id}.js`] }),
      st = R.styles[id],
      T = R.type,
      o = Object.assign({ highlight: '#ffd84d' }, st.captionStyle),
      C = T.captionColors(o),
      chip = o.chip || 'rgba(22,24,36,.86)',
      grounds = [T.laidOver(chip, '#ffffff'), T.laidOver(chip, '#000000')];
    for (const g of grounds) {
      assert.ok(T.contrast(C.said, g) >= 4.5, `${id}: a said word ${T.contrast(C.said, g).toFixed(2)} : 1 on ${g}`);
      assert.ok(T.contrast(C.unsaid, g) >= 4.5, `${id}: an unsaid word ${T.contrast(C.unsaid, g).toFixed(2)} : 1 on ${g}`);
    }
    assert.ok(T.contrast(C.active, C.pill) >= 4.49, `${id}: the word being said ${T.contrast(C.active, C.pill).toFixed(2)} : 1 on its pill ${C.pill}`);
    assert.ok(T.contrast(C.unsaid, grounds[0]) < T.contrast(C.said, grounds[0]) - 1, `${id}: the unsaid word is dimmer (${C.unsaid} vs ${C.said})`);
  }
});

test('legible: a colour that reads is left alone; one that does not moves only as far as it must', () => {
  const T = load().type;
  assert.equal(T.legible('#ffffff', ['#101010'], 4.5, '#ffffff'), '#ffffff');
  const v = T.legible('#7a5cff', ['#ffffff'], 4.5, '#000000');
  assert.ok(T.contrast(v, '#ffffff') >= 4.5 && T.contrast(v, '#ffffff') < 4.7, `moved to ${v}: ${T.contrast(v, '#ffffff')}`);
  assert.equal(T.laidOver('rgba(0,0,0,.5)', '#ffffff'), 'rgb(128,128,128)');
});

const words = (say, step = 0.3) => {
  let t = 1;
  return say.split(' ').map(w => {
    const o = { w, t0: t, t1: t + step * 0.8 };
    t += step + (/[.!?]$/.test(w) ? 0.5 : 0);
    return o;
  });
};

test('phrase captions: groups of two or three, never across a comma or a sentence end, no orphan', () => {
  const T = load().type,
    W = words('A bubble is lighter than the water around it, so the water pushes it up. Small bubbles climb slowly. Big ones race to the *top!*'),
    G = load.plain(T.wordGroups(W, { mode: 'phrase' })).map(g => g.text);
  // the phraser never leaves an article or a preposition at a group's end ("lighter than the | water")
  assert.deepEqual(G, ['A bubble', 'is lighter', 'than the water', 'around it', 'so the water', 'pushes it up', 'Small bubbles', 'climb slowly', 'Big ones race', 'to the top!']);
  for (const say of ['One two three four.', 'Tiny words go a b c d e f g, then stop now.', 'Extraordinarily complicated vocabulary.']) {
    const gs = T.wordGroups(words(say), { mode: 'phrase' });
    assert.equal(gs.map(g => g.words.length).reduce((a, b) => a + b, 0), say.split(' ').length, say);
    for (const g of gs) {
      assert.ok(g.words.length <= 3, `${say}: ${g.text}`);
      assert.ok(!/[,.]/.test(g.text), `${say}: a group carries no comma or full stop: ${g.text}`);
    }
    assert.ok(gs.length < 2 || gs[gs.length - 1].words.length > 1 || gs[gs.length - 2].words.length < 3, `${say}: an orphan ${gs.map(g => g.text)}`);
  }
  // one word at a time: each word its own group, as before
  assert.deepEqual(load.plain(T.wordGroups(W, { mode: 'word' })).map(g => g.text).slice(0, 3), ['A', 'bubble', 'is']);
  const em = T.wordGroups(W, { mode: 'phrase' }).flatMap(g => g.words).filter(w => w.em);
  assert.deepEqual(load.plain(em.map(w => w.text)), ['top!']);
});

test('the chip leaves no word alone that the chip before it could share', () => {
  const T = load().type,
    chips = say => load.plain(T.chunks(words(say), {})).map(c => c.text);
  // the limits break "honey hardly ever spoils.": never with the last word alone; "in ancient tombs" stays one phrase
  assert.deepEqual(chips('Sealed like that, honey hardly ever spoils. Jars found in ancient tombs were still good to eat.'),
    ['Sealed like that,', 'honey hardly', 'ever spoils.', 'Jars found', 'in ancient tombs were', 'still good to eat.']);
  // a word alone after a comma, a sentence end or a pause stays alone: it is a phrase of its own
  assert.deepEqual(chips('Wait. Then it goes.'), ['Wait.', 'Then it goes.']);
  // a chip of two keeps both: nothing is left to share
  assert.deepEqual(chips('Extraordinarily complicated vocabulary.'), ['Extraordinarily', 'complicated', 'vocabulary.']);
  for (const say of ['One two three four five.', 'A bubble is lighter than the water around it, so the water pushes it up.']) {
    const cs = T.chunks(words(say), {});
    assert.equal(cs.map(c => c.words.length).reduce((a, b) => a + b, 0), say.split(' ').length, say);
    cs.forEach((c, n) => n && assert.ok(c.on >= cs[n - 1].t1 - 1e-9 || c.on >= c.t0 - 0.1 - 1e-9, `${say}: chip ${n} shows before the one before has ended`));
  }
});

// the phraser (engine.js phrase / breakCost): what must never be split, in chips of four words and 22 letters and in
// phrase captions of three words and 16 letters
const SAYS = [
  ['On a hot summer day a big oak drinks up to four hundred litres from the soil.', ['four hundred litres', 'a big oak', 'from the soil']],
  ['A redwood lifts water a hundred metres up into the sky, and it has no pump at all.', ['a hundred metres', 'into the sky', 'no pump']],
  ['One trip around us takes twenty nine and a half days.', ['twenty nine and a half']],
  ['It weighs 3.5 kg and costs about 250 dollars in New York City today.', ['3.5 kg', '250 dollars', 'New York City']],
  ['In 1969 Neil Armstrong walked on the Moon for two and a half hours.', ['Neil Armstrong', 'the Moon', 'two and a half hours']],
  ['The temperature drops to minus forty degrees at the top of the mountain.', ['minus forty degrees', 'the top', 'the mountain']],
  ['So every forest on the globe is a giant fountain, and sunlight is its pump.', ['the globe', 'a giant fountain', 'its pump']],
  ['At new moon it is still up there all day, hiding in the Sun’s glare.', ['the Sun’s glare']],
  ['Over 12,000 people saw the 3 percent rise in the Pacific Ocean last year.', ['12,000 people', '3 percent', 'the Pacific Ocean']],
];
const chipsOf = (T, say, o) => (o.mode ? T.wordGroups(words(say), o) : T.chunks(words(say), o)).map(c => c.words.map(w => (w.text != null ? w.text : String(w.w).replace(/\*/g, '').replace(/[,.]$/, ''))));

test('the phraser never breaks a number with its unit, a name, or an article or a preposition from its noun', () => {
  const T = load().type;
  for (const [say, keep] of SAYS)
    for (const o of [{}, { mode: 'phrase' }]) {
      const cs = chipsOf(T, say, o),
        flat = cs.flat(),
        // the word index where each chip starts
        starts = new Set(cs.map((c, n) => cs.slice(0, n).reduce((s, x) => s + x.length, 0)));
      assert.equal(flat.length, say.split(' ').length, say);
      for (const unit of keep) {
        const u = unit.split(' ');
        if (o.mode && (unit.length > 20 || u.length > 4)) continue; // longer than a phrase caption may run: it breaks at its "and"
        const at = flat.findIndex((w, i) => u.every((x, k) => (flat[i + k] || '').replace(/[^\p{L}\p{N}’.,]/gu, '') === x.replace(/[^\p{L}\p{N}’.,]/gu, '')));
        assert.ok(at >= 0, `${say}: “${unit}” in ${JSON.stringify(cs)}`);
        for (let k = at + 1; k < at + u.length; k++) assert.ok(!starts.has(k), `${o.mode || 'chip'}: “${unit}” is split — ${cs.map(c => c.join(' ')).join(' | ')}`);
      }
    }
  // a number longer than a phrase caption's line breaks at its "and", never inside "twenty nine" or "a half"
  assert.deepEqual(load.plain(chipsOf(T, 'One trip around us takes twenty nine and a half days.', { mode: 'phrase' }).map(c => c.join(' ')).slice(-2)), ['twenty nine', 'and a half days']);
  // counting is not one number: "one two three four" breaks like any words
  assert.ok(chipsOf(T, 'One two three four.', { mode: 'phrase' }).every(c => c.length <= 3));
  // "and" between numbers is part of them; between two clauses it is where the chip breaks
  assert.deepEqual(load.plain(chipsOf(T, 'The ball rolls and the dog runs after it very fast.', {}).map(c => c.join(' '))), ['The ball rolls', 'and the dog runs', 'after it very fast']);
});

test('the phraser keeps every chip inside its limits, and prefers a pause to a break mid-phrase', () => {
  const T = load().type;
  for (const [say] of SAYS) {
    for (const c of T.chunks(words(say), {})) {
      const big = /twenty nine and a half days|two and a half hours/.test(c.text);
      assert.ok(big || (c.words.length <= 4 && c.text.length <= 22), `a chip over its limits: “${c.text}”`);
      assert.ok(c.words.length <= 6 && c.text.length <= 35, `a chip far over its limits: “${c.text}”`);
    }
    // a phrase caption runs over (at most one word, 25 % of the letters) only to keep a number or a name whole
    for (const g of T.wordGroups(words(say), { mode: 'phrase' })) {
      const whole = g.words.length <= 3 && g.text.length <= 16;
      assert.ok(whole || (/\d|hundred|forty|half|York|Armstrong|Pacific/.test(g.text) && g.words.length <= 4 && g.text.length <= 20), `a phrase caption over its limits: “${g.text}”`);
    }
  }
  // the same five words: without a pause the break goes before "and"; a pause of 0.3 s after "bright" moves it there
  const W = say => words(say, 0.3);
  const plain = W('The light is very bright and warm today here.'),
    paused = plain.map((w, i) => (i >= 5 ? Object.assign({}, w, { t0: w.t0 + 0.3, t1: w.t1 + 0.3 }) : w));
  assert.deepEqual(load.plain(T.chunks(plain, {})).map(c => c.text), ['The light is', 'very bright', 'and warm today here.']);
  const p = load.plain(T.chunks(paused, {})).map(c => c.text);
  assert.ok(p.some(t => /bright$/.test(t)), JSON.stringify(p));
  // the chip's text lays out on at most two lines inside the caption zone, the longest number phrase too
  const R = load({ files: ['styles/_kit.js', 'styles/flat.js'] }),
    ctx = new Proxy({}, { get: (o, k) => (k in o ? o[k] : k === 'measureText' ? s => ({ width: String(s).length * 34, actualBoundingBoxAscent: 44, actualBoundingBoxDescent: 12 }) : () => {}), set: (o, k, v) => ((o[k] = v), true) });
  for (const [say] of SAYS)
    for (const c of R.type.chunks(words(say), {})) {
      const L = R.type.layout(ctx, c.text, { font: 'body', weight: 800, size: 62, maxWidth: R.ZONES.captions.w - 60 - 62 * 1.2, maxLines: 2, lineHeight: 1.25, minSize: 62 * 0.7 });
      assert.ok(L.lines.length <= 2 && L.width <= R.ZONES.captions.w - 60 - 62 * 1.2 + 1, `“${c.text}”: ${L.lines.length} lines, ${L.width} px`);
    }
});

test('one word at a time: every word of a number phrase is its own caption, in order, nothing lost', () => {
  const T = load().type;
  for (const [say] of SAYS) {
    const G = T.wordGroups(words(say), { mode: 'word' });
    assert.equal(G.length, say.split(' ').length, say);
    G.forEach((g, n) => n && assert.ok(g.t0 >= G[n - 1].t0 && g.words.length === 1, say));
  }
  assert.deepEqual(load.plain(T.wordGroups(words('It drinks four hundred litres.'), { mode: 'word' }).map(g => g.text)), ['It', 'drinks', 'four', 'hundred', 'litres']);
});

test('captionStyle: the modes and the keys of big captions, each bad one a line', () => {
  const R = load(),
    probs = v => load.plain(R.validate(v, { meta: {} })).filter(l => /captionStyle/.test(l));
  const v = { captionStyle: 'phrase', scenes: [{ title: 'x' }] };
  R.video(v);
  assert.deepEqual(load.plain(R._video.captionStyle), { mode: 'phrase' });
  assert.deepEqual(probs({ captionStyle: { mode: 'phrase', mark: 'box', scale: 1.2, upper: true, maxWords: 2 }, scenes: [{}] }), []);
  assert.deepEqual(probs({ captionStyle: { mode: 'chip', chip: '#000' }, scenes: [{}] }), []);
  assert.match(probs({ captionStyle: { mode: 'phrase', mark: 'emoji' }, scenes: [{}] })[0], /captionStyle.mark: "emoji" — how a \*starred\* word is marked: 'underline' \(default\), 'box' or 'none'/);
  assert.match(probs({ captionStyle: { mode: 'word', scale: 3 }, scenes: [{}] })[0], /captionStyle.scale: .* 1 \(not at all\) … 1.4 — got 3/);
  assert.match(probs({ captionStyle: { mode: 'phrase', sacle: 1.1 }, scenes: [{}] })[0], /unknown key 'sacle' — did you mean "scale"\? \(phrase captions take/);
  assert.match(probs({ captionStyle: 'phrases', scenes: [{}] })[0], /'phrase' \(two or three words at a time\).*did you mean "phrase"/);
});

test('the chip never blinks out between phrases: it holds until the next takes over within 0.6 s, and leaves after a pause', () => {
  const R = load({ files: ['styles/_kit.js', 'styles/flat.js'] }),
    fn = () => {},
    ctx = new Proxy({}, { get: (o, k) => (k in o ? o[k] : k === 'measureText' ? s => ({ width: String(s).length * 30, actualBoundingBoxAscent: 40, actualBoundingBoxDescent: 10 }) : fn), set: (o, k, v) => ((o[k] = v), true) }),
    W = (w, t0, t1) => ({ w, t0, t1 }),
    words = [W('Watch', 0.4, 0.75), W('the', 0.75, 0.961), W('ball', 0.961, 1.241), W('stop,', 1.241, 1.521), W('then', 1.896, 2.24), W('go', 2.24, 2.411), W('on.', 2.411, 2.583), W('Later', 4, 4.4)],
    at = T => R.type.captions(ctx, words, T, { highlight: '#ffd84d' });
  for (const T of [1.6, 1.68, 1.75, 1.79]) {
    const c = at(T);
    assert.ok(c && c.text === 'Watch the ball stop,' && c.alpha === 1 && c.scale === 1, `at ${T} s the first chip holds, whole: ${c && c.text} ${c && c.alpha}`);
  }
  assert.equal(at(1.8).text, 'then go on.', 'the next chip takes over 0.1 s before its first word');
  const out = at(2.583 + 0.12);
  assert.ok(out.alpha === 1 && out.scale < 1, `after the sentence, with a pause to follow, the chip shrinks away whole (alpha ${out.alpha}, scale ${out.scale})`);
  assert.equal(at(2.583 + 0.2), undefined, '…and is gone');
});

/** A canvas stand-in that keeps globalAlpha honest (save / restore / *=), so a test sees what alpha a chip is painted at. */
function stubCtx() {
  const fn = () => {},
    stack = [];
  const o = { globalAlpha: 1, fills: [] };
  o.save = () => stack.push(o.globalAlpha);
  o.restore = () => (o.globalAlpha = stack.pop());
  o.fill = () => o.fills.push(o.globalAlpha);
  o.fillText = () => o.fills.push(o.globalAlpha);
  o.measureText = s => ({ width: String(s).length * 30, actualBoundingBoxAscent: 40, actualBoundingBoxDescent: 10 });
  return new Proxy(o, { get: (t, k) => (k in t ? t[k] : fn), set: (t, k, v) => ((t[k] = v), true) });
}
const speech = () => {
  // phrases with every kind of gap: none, a short breath (held), a pause (the chip leaves), a sentence end
  const out = [];
  let t = 0.5;
  const say = (text, gap) => {
    for (const w of text.split(' ')) {
      out.push({ w, t0: t, t1: t + 0.22 });
      t += 0.25;
    }
    t += gap;
  };
  say('A thin cold crust floats on the mantle,', 0.19);
  say('a slow ocean of hot rock.', 0.9);
  say('Gas', 0.05);
  say('stays hidden until the pressure wins,', 0.45);
  say('all things that tug on that nerve.', 0);
  return out;
};

test('no ghost chip: every frame a chip is drawn it is opaque, its words read at 4.5 : 1 on it and are inside it', () => {
  for (const id of ['flat', 'origami', 'halftone', 'watercolor', 'neon']) {
    const R = load({ files: ['styles/_kit.js', `styles/${id}.js`] }),
      o = Object.assign({ highlight: '#ffd84d', bottom: 1505 }, R.styles[id].captionStyle),
      words = speech();
    let drawn = 0;
    for (let T = 0; T < 14; T += 1 / 120) {
      const ctx = stubCtx(),
        c = R.type.captions(ctx, words, T, o);
      if (!c) {
        assert.equal(ctx.fills.length, 0, `${id} ${T.toFixed(3)}: nothing reported, nothing painted`);
        continue;
      }
      drawn++;
      assert.ok(ctx.fills.every(a => a === 1), `${id} ${T.toFixed(3)}: “${c.text}” painted at alpha ${Math.min(...ctx.fills)}`);
      assert.ok(c.alpha === 1 && c.plate >= 0.8 && c.ink >= 4.5 && c.shown === c.text.split(' ').length, `${id} ${T.toFixed(3)}: ${JSON.stringify(load.plain(c))}`);
    }
    assert.ok(drawn > 900, `${id}: the chip was on screen (${drawn} of 1680 steps)`);
  }
});

test('a phrase change is a clean swap: the chip keeps its place and size on the first frame, then eases to the new words', () => {
  const R = load({ files: ['styles/_kit.js', 'styles/flat.js'] }),
    o = Object.assign({ highlight: '#ffd84d', bottom: 1505 }, R.styles.flat.captionStyle),
    words = speech(),
    chunks = R.type.chunks(words, o),
    at = T => R.type.captions(stubCtx(), words, T, o);
  let swaps = 0,
    leaves = 0;
  for (let n = 1; n < chunks.length; n++) {
    const c = chunks[n],
      before = at(c.on - 1e-4),
      first = at(c.on + 1e-4),
      settled = at(c.on + 0.2);
    assert.equal(first.text, c.text);
    if (before) {
      swaps++;
      assert.notEqual(before.text, c.text);
      assert.ok(Math.abs(first.w - before.w) < 3 && Math.abs(first.h - before.h) < 3, `swap into “${c.text}”: the chip starts at its old size (${before.w.toFixed(0)} → ${first.w.toFixed(0)})`);
      // the width follows the words: never a step of more than 45 % of the change in 1/60 s, and it arrives
      let prev = first.w;
      for (let T = c.on; T < c.on + 0.2; T += 1 / 60) {
        const w = at(T).w;
        assert.ok(Math.abs(w - prev) <= 0.45 * Math.abs(settled.w - before.w) + 1, `“${c.text}” at ${T.toFixed(3)}: the width jumps ${prev.toFixed(0)} → ${w.toFixed(0)}`);
        prev = w;
      }
      assert.ok(Math.abs(at(c.on + 0.15).w - settled.w) < 0.5, 'the swap is over in 0.14 s');
    } else {
      leaves++;
      assert.ok(first.scale < 0.9 && Math.abs(settled.scale - 1) < 0.02, `from nothing, “${c.text}” pops in by its scale (${first.scale} → ${settled.scale})`);
    }
  }
  assert.ok(swaps >= 3 && leaves >= 1, `swaps ${swaps}, entrances after a pause ${leaves}`);
});

test('big captions on a plate: drawn in full or not at all, the plate eases from word to word', () => {
  const R = load({ files: ['styles/_kit.js', 'styles/flat.js'] }),
    o = { mode: 'word', plate: true, chip: R.styles.flat.captionStyle.chip, highlight: '#ffd84d', bottom: 1505 },
    words = speech();
  let prev = null;
  for (let T = 0; T < 14; T += 1 / 120) {
    const ctx = stubCtx(),
      c = R.type.captions(ctx, words, T, o);
    if (!c) {
      prev = null;
      continue;
    }
    assert.ok(ctx.fills.every(a => a === 1) && c.alpha === 1 && c.ink >= 4.5 && c.shown === 1, `${T.toFixed(3)}: “${c.text}” ${JSON.stringify(load.plain(c))}`);
    if (prev && prev.text !== c.text) assert.ok(Math.abs(prev.w - c.w) < 40, `${T.toFixed(3)}: “${prev.text}” → “${c.text}”: the plate keeps its width on the swap (${prev.w.toFixed(0)} → ${c.w.toFixed(0)})`);
    prev = c;
  }
  // without a plate nothing changes: the words fade in over 0.05 s as before
  const plain = R.type.captions(stubCtx(), words, words[0].t0 - 0.06 + 0.02, { mode: 'word' });
  assert.ok(plain && plain.alpha > 0 && plain.alpha < 1 && plain.plate === undefined, `outlined words keep their fade: ${JSON.stringify(load.plain(plain))}`);
});
