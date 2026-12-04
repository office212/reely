/**
 * anchors.test.js — the anchor parser (bug 5): every spelling it reads, every spelling it refuses and what it says
 * instead, the head registry ('@beat' and friends), the '~' operator, global time specs (Reel.timeAt) and the
 * build-time audit that walks a whole video, anchors in draw() code included.
 * Run with `reely selftest anchor` (or `node --test tests/unit/anchors.test.js`).
 */
'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('fs'),
  path = require('path'),
  load = require('./_load');

// Four scenes of 4, 5, 4 and 6 s. Scene 3 says nothing; "molecules" is said in scenes 2 and 4, "lock" only in 2.
// Scene 4 holds the awkward words: the heads' names (beat, start, end) as spoken words, and words with punctuation in them.
const META = {
  scenes: 4,
  narration: {
    scenes: [
      { duration: 4, words: [['Ice', 0.9, 1.1], ['floats.', 1.2, 1.7], ['Ice', 2.0, 2.2], ['is', 2.25, 2.4], ['lighter.', 2.5, 3.2]] },
      { duration: 5, words: [['Tiny', 4.9, 5.2], ['molecules', 5.25, 5.9], ['lock', 6.0, 6.3], ['together.', 6.35, 7.0]] },
      { duration: 4, words: [] },
      { duration: 6, words: [['Feel', 13.9, 14.1], ['the', 14.15, 14.25], ['beat,', 14.3, 14.6], ['start', 14.7, 15.0], ['to', 15.05, 15.15], ['end:', 15.2, 15.5], ['the', 15.6, 15.7], ['top-10', 15.75, 16.2], ['U.S.', 16.3, 16.7], ['molecules.', 16.8, 17.4]] }, // prettier-ignore
    ],
  },
};
const fresh = () => load({ meta: META });
// the engine alone: the tests of its head registry must not see the heads modules/beats.js registers ('@beat', '@bar', …)
const bare = () => load({ meta: META, modules: false });
const message = fn => {
  try {
    fn();
  } catch (e) {
    return e.message;
  }
  return null;
};

/** The parser this work replaced, verbatim: one regex, one order (phrase, .end, #n, offset). The oracle for "nothing moved". */
function oldTimeOf(R, i, spec) {
  const normWord = w =>
    String(w)
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]/gu, '');
  if (typeof spec === 'number') return spec;
  if (spec == null) return 0;
  const str = String(spec).trim();
  if (str[0] !== '@') {
    if (isFinite(+str)) return +str;
    throw new Error('cannot read the time');
  }
  const m = str.slice(1).match(/^(.*?)(\.end)?(?:#(\d+))?\s*(?:([+-])\s*(\d*\.?\d+))?$/),
    phrase = m[1].trim(),
    off = m[5] ? (m[4] === '-' ? -1 : 1) * +m[5] : 0;
  if (phrase === 'start') return off;
  if (phrase === 'end') return R.SCENE_DURS[i] + off;
  const ws = R.sceneWords(i),
    want = phrase.split(/\s+/).map(normWord).filter(Boolean);
  let nth = +m[3] || 1;
  for (let a = 0; want.length && a + want.length <= ws.length; a++)
    if (want.every((k, j) => ws[a + j].key === k) && --nth === 0) return +((m[2] ? ws[a + want.length - 1].t1 : ws[a].t0) + off).toFixed(3);
  throw new Error('matches nothing');
}
const old = (R, i, spec) => {
  try {
    return oldTimeOf(R, i, spec);
  } catch (e) {
    return undefined;
  }
};

test('anchors: every spelling of the canonical form, and `#n` / `.end` in either order', () => {
  const R = fresh(),
    t = s => R.timeOf(0, s);
  assert.equal(t('@ice'), 0.9);
  assert.equal(t('@ice#2'), 2);
  assert.equal(t('@ice.end'), 1.1);
  assert.equal(t('@ice#2.end'), 2.2, "'#n.end' — the order the old parser read as the word \"ice2end\"");
  assert.equal(t('@ice.end#2'), 2.2, "'.end#n' — the one order it knew");
  assert.equal(t('@ice#2.end+0.3'), 2.5);
  assert.equal(t('@ice.end#2+0.3'), 2.5);
  assert.equal(t('@ice#2.end-0.25'), 1.95);
  assert.equal(t('@ice #2'), 2, 'a space before a part does not count');
  assert.equal(t('@ice #2 .end'), 2.2);
  assert.equal(t('@ice .end #2 + 0.3'), 2.5);
  assert.equal(t('  @ice#2  '), 2);
  assert.equal(t('@ICE#2.END'), 2.2, 'case does not count, in the word or in .end');
  assert.equal(t('@ice.start'), 0.9, "'.start' says what the default is");
  assert.equal(t('@ice#2.start+0.1'), 2.1);
  assert.equal(t('@ice#1'), 0.9);
  assert.equal(t('@is lighter'), 2.25);
  assert.equal(t('@is lighter.end'), 3.2, 'a phrase ends when its last word ends');
  assert.equal(t('@is lighter#1.end+0.25'), 3.45);
  assert.equal(t('@floats.'), 1.2, 'punctuation copied from the sentence does not count');
  assert.equal(t('@floats..end'), 1.7);
  assert.equal(t('@ice+.5'), 1.4, 'an offset may start with the point');
  assert.equal(t('@ice-2'), -1.1, 'an offset may leave the scene');
  assert.equal(t('@start'), 0);
  assert.equal(t('@start+0.4'), 0.4);
  assert.equal(t('@end'), 4);
  assert.equal(t('@end-1'), 3);
  assert.equal(t('@end - 1'), 3);
  assert.equal(R.timeOf(1, '@tiny molecules#1.end'), 1.9);
  assert.equal(R.timeOf(0, 1.5), 1.5);
  assert.equal(R.timeOf(0, '2.5'), 2.5);
  assert.equal(R.timeOf(0, null), 0);
});

test('anchors: a quoted phrase is always the spoken word; punctuation inside a word stays part of it', () => {
  const R = fresh(),
    t = s => R.timeOf(3, s);
  assert.equal(t('@"beat"'), 1.3, 'the word "beat", not the beat grid');
  assert.equal(t("@'beat'.end"), 1.6);
  assert.equal(t('@"start"'), 1.7, 'the word "start", not the scene\'s first instant');
  assert.equal(t('@"end"'), 2.2);
  assert.equal(t('@"end".end+0.1'), 2.6);
  assert.equal(t('@"the"#2'), 2.6);
  assert.equal(t('@start'), 0);
  assert.equal(t('@end'), 6);
  assert.equal(t('@start to end'), 1.7, 'a phrase of several words is never a head');
  assert.equal(t('@the beat'), 1.15);
  assert.equal(t('@top-10#1'), 2.75, 'a hyphenated word with a number, as before');
  assert.equal(t('@top-10.end'), 3.2);
  assert.equal(t('@U.S.'), 3.3);
  assert.equal(t('@U.S..end'), 3.7);
  assert.equal(t('@u.s. molecules'), 3.3);
  assert.equal(t('@Start'), 1.7, "a capital letter still means the word, as it did: only lower-case '@start' is the head");
});

test('anchors: nothing that resolved before resolves differently (the old parser is the oracle)', () => {
  const R = fresh();
  let compared = 0;
  for (let i = 0; i < 4; i++) {
    const ws = META.narration.scenes[i].words.map(w => w[0]),
      phrases = [];
    for (let a = 0; a < ws.length; a++) for (let n = 1; n <= 3 && a + n <= ws.length; n++) phrases.push(ws.slice(a, a + n).join(' '));
    for (const ph of phrases.concat(['start', 'end', 'nothing', 'ice floats ice']))
      for (const tail of ['', '.end', '#1', '#2', '#3', '.end#1', '.end#2', '+0.25', '-0.4', '.end+0.1', '#2-0.3', '.end#2+1', ' #2', ' - 0.3', ' +.5']) {
        const spec = '@' + ph + tail,
          was = old(R, i, spec);
        if (was === undefined) continue; // it failed before: free to fail better, or to work
        if (/^@(start|end)\s*(\.end|#)/.test(spec)) continue; // '@end#2', '@start.end': the suffix was ignored in silence; now an error (below)
        assert.equal(R.timeOf(i, spec), was, `scene ${i + 1} ${spec}`);
        compared++;
      }
  }
  assert.ok(compared > 300, `only ${compared} anchors compared`);
});

test('anchors: every anchor the videos and fixtures of this repository use resolves exactly as before', () => {
  let compared = 0;
  for (const dir of ['videos', 'tests'])
    for (const f of fs.readdirSync(path.join(load.ROOT, dir)).filter(f => f.endsWith('.scene.js'))) {
      const src = fs.readFileSync(path.join(load.ROOT, dir, f), 'utf8'),
        nar = /^\/\/@narration\s+(\S+)/m.exec(src);
      if (!nar || /^\/\/ expect: build-error/m.test(src)) continue; // a fixture that must not build spells its anchors wrongly on purpose
      const manifest = JSON.parse(fs.readFileSync(path.join(load.ROOT, dir, nar[1]), 'utf8')),
        R = load({ meta: { scenes: manifest.scenes.length, narration: { scenes: manifest.scenes.map(s => ({ duration: s.duration, words: s.words })) } } });
      for (const m of src.matchAll(/'(@[^'\n]*)'/g))
        for (let i = 0; i < manifest.scenes.length; i++) {
          const was = old(R, i, m[1]);
          if (was === undefined) continue;
          assert.equal(R.timeOf(i, m[1]), was, `${f} scene ${i + 1} ${m[1]}`);
          compared++;
        }
    }
  assert.ok(compared > 60, `only ${compared} anchors compared`);
});

test('anchors: what cannot be read fails with one line — scene, anchor, what is wrong, the spelling that works', () => {
  const R = fresh(),
    FORM = ' (the form is @phrase[#n][.end][±seconds])',
    cases = [
      ['@ice+0.3#2', "the offset +0.3 must come last — did you mean '@ice#2+0.3'?"],
      ['@ice+0.3.end', "the offset +0.3 must come last — did you mean '@ice.end+0.3'?"],
      ['@ice#2-0.5.end', "the offset -0.5 must come last — did you mean '@ice#2.end-0.5'?"],
      ['@ice#1#2', "it has 2 occurrence numbers (#1 and #2) — did you mean '@ice#1' or '@ice#2'?"],
      ['@ice#2#3', "it has 2 occurrence numbers (#2 and #3) — did you mean '@ice#2'?"], // there is no third "ice": only what resolves is offered
      ['@ice.end.end', "'.end' is written more than once — did you mean '@ice.end'?"],
      ['@ice.start.end', "it says both '.start' and '.end' — did you mean '@ice.end' or '@ice'?"],
      ['@ice+0.3+0.2', "it has 2 offsets (+0.3 and +0.2) — did you mean '@ice+0.5'?"],
      ['@ice+', "the '+' has no seconds after it — did you mean '@ice' or '@ice+0.3'?"],
      ['@ice.end -', "the '-' has no seconds after it — did you mean '@ice.end' or '@ice.end-0.3'?"],
      ['@ice.end#2+', "the '+' has no seconds after it — did you mean '@ice#2.end' or '@ice#2.end+0.3'?"], // the suggestion is in the canonical order
      ['@ice+0.2+', "the '+' has no seconds after it — did you mean '@ice+0.2'?"],
      ['@ice.ends', "'.ends' is not a modifier (there are '.end' and '.start') — did you mean '@ice.end'?"],
      ['@ice.stop', "'.stop' is not a modifier (there are '.end' and '.start') — did you mean '@ice.end'?"],
      ['@ice#2.finish+0.1', "'.finish' is not a modifier (there are '.end' and '.start') — did you mean '@ice#2.end+0.1'?"],
      ['@ice.begin', "'.begin' is not a modifier (there are '.end' and '.start') — did you mean '@ice'?"],
      ['@ice.strat', "'.strat' is not a modifier (there are '.end' and '.start') — did you mean '@ice'?"],
      ['@ice. end', "'.end' is written without a space after the point — did you mean '@ice.end'?"],
      ['@ice# 2', "'#' and its number are written together ('#2') — did you mean '@ice#2'?"],
      ['@ice+0.5s', "an offset is plain seconds, without a unit ('s') — did you mean '@ice+0.5'?"],
      ['@ice+300ms', "an offset is plain seconds, without a unit ('ms') — did you mean '@ice+0.3'?"],
      ['@ice+0,3', "the decimal mark of an offset is a point — did you mean '@ice+0.3'?"],
      ['@ice#0', "occurrences are counted from 1 — did you mean '@ice' (the first) or '@ice#2'?"],
      ['@end#2', "'@end' is the scene's last instant and takes only an offset — did you mean '@end'? — the spoken word \"end\" is '@\"end\"#2'"],
      ['@start.end', "'@start' is the scene's first instant and takes only an offset — did you mean '@start'? — the spoken word \"start\" is '@\"start\".end'"],
      ['@end.end-0.5', "'@end' is the scene's last instant and takes only an offset — did you mean '@end-0.5'? — the spoken word \"end\" is '@\"end\".end-0.5'"],
      ['@+0.3', "it names no word — did you mean '@start+0.3'?"],
      ['@', 'it names no word'],
      ['@#2', 'it names no word'],
      ['@.end', 'it names no word'],
      ['@""', 'it names no word'],
      ['@...', 'it names no word'],
    ];
  for (const [spec, why] of cases) assert.equal(message(() => R.timeOf(0, spec)), `scene 1: cannot read the anchor ${JSON.stringify(spec)} — ${why}${FORM}`);
  // the corrected spelling is offered only when it resolves; otherwise the line says why it would not
  assert.equal(
    message(() => R.timeOf(0, '@icee.ends')),
    'scene 1: cannot read the anchor "@icee.ends" — \'.ends\' is not a modifier (there are \'.end\' and \'.start\') — the form is @phrase[#n][.end][±seconds], but \'@icee.end\' does not resolve either: ' +
      'the word anchor "@icee.end" matches nothing in its narration "Ice floats. Ice is lighter." — closest: \'@Ice\'',
  );
  assert.match(message(() => R.timeOf(0, 'soon')), /^scene 1: cannot read the time "soon" — use seconds or a word anchor such as '@gravity'$/);
  assert.equal(message(() => R.timeOf(1, '3:@word')), "scene 2: cannot read the time \"3:@word\" — a time inside a scene is scene-local: write '@word', or move it into scene 3 (the form 'N:…' names a scene from the video level: tracks, mix lanes, an sfx without `scene`)");
  assert.match(message(() => R.timeOf(7, '@ice')), /cannot read the anchor "@ice" in scene 8: the video has 4 scenes/);
  const plain = load({ meta: { scenes: 3, sceneDuration: 4 } });
  assert.equal(message(() => plain.timeOf(0, '@ice#2.end')), 'scene 1: the word anchor "@ice#2.end" needs a narration manifest — run `reely narrate` and set //@narration');
  assert.equal(plain.timeOf(2, '@end-1'), 3, '@start and @end need no narration');
});

test('anchors: a word the scene does not say — the closest words, how often it is said, which scene says it', () => {
  const R = fresh(),
    said1 = 'matches nothing in its narration "Ice floats. Ice is lighter."',
    said2 = 'matches nothing in its narration "Tiny molecules lock together."';
  assert.equal(message(() => R.timeOf(0, '@lightr')), `scene 1: the word anchor "@lightr" ${said1} — closest: '@lighter'`);
  assert.equal(message(() => R.timeOf(0, '@light')), `scene 1: the word anchor "@light" ${said1} — closest: '@lighter'`, 'a prefix');
  assert.equal(message(() => R.timeOf(0, '@floating')), `scene 1: the word anchor "@floating" ${said1} — closest: '@floats'`);
  assert.equal(message(() => R.timeOf(0, '@ic')), `scene 1: the word anchor "@ic" ${said1} — closest: '@Ice', '@is'`);
  assert.equal(message(() => R.timeOf(1, '@tiny molecule')), `scene 2: the word anchor "@tiny molecule" ${said2} — closest: '@Tiny molecules'`);
  assert.equal(message(() => R.timeOf(1, '@tiny lock')), `scene 2: the word anchor "@tiny lock" ${said2} — its words are all said, but not next to each other in this order`);
  assert.equal(message(() => R.timeOf(0, '@zebra')), `scene 1: the word anchor "@zebra" ${said1}`, 'nothing close: nothing invented');
  assert.equal(message(() => R.timeOf(0, '@ice#3')), `scene 1: the word anchor "@ice#3" ${said1} — "ice" is said 2 times in this scene, so there is no #3 (use #1–#2)`);
  assert.equal(message(() => R.timeOf(0, '@floats#2.end')), `scene 1: the word anchor "@floats#2.end" ${said1} — "floats" is said once in this scene, so there is no #2 (write '@floats.end')`);
  assert.equal(message(() => R.timeOf(0, '@lock')), `scene 1: the word anchor "@lock" ${said1} — scene 2 says it: an anchor hears only the words of its own scene`);
  assert.equal(message(() => R.timeOf(0, '@molecules')), `scene 1: the word anchor "@molecules" ${said1} — scene 2 and 4 say it: an anchor hears only the words of its own scene`);
  assert.equal(message(() => R.timeOf(2, '@ice')), 'scene 3: the word anchor "@ice" matches nothing in its narration "" — this scene says nothing — scene 1 says it: an anchor hears only the words of its own scene');
  assert.equal(message(() => R.timeOf(0, '@End of story')), `scene 1: the word anchor "@End of story" ${said1}`);
  assert.equal(message(() => R.timeOf(0, '@End')), `scene 1: the word anchor "@End" ${said1} — scene 4 says it: an anchor hears only the words of its own scene — the anchor head is written in lower case: '@end'`);
});

test('anchors: a head registered by a module — #n, an argument, .end, the offset, and what a missing event says', () => {
  const R = bare(),
    calls = [];
  // a test head: an event every 0.75 s — in a scene from its start (scene-local), at video level over the whole video
  const tick = R.anchors.define('tick', (arg, ctx) => {
    calls.push({ arg, i: ctx.i, nth: ctx.nth, n: ctx.n, end: ctx.end, off: ctx.off, words: ctx.words.length, near: ctx.near, spec: ctx.spec });
    const step = arg === 'fast' ? 0.25 : 0.75,
      t = (ctx.nth - 1) * step + (ctx.end ? 0.1 : 0),
      limit = ctx.i == null ? ctx.DURATION : ctx.DURS[ctx.i];
    return t < limit ? t : undefined;
  });
  assert.equal(typeof tick, 'function');
  assert.ok(R.anchors.has('tick'));
  assert.deepEqual(load.plain(R.anchors.heads()), ['tick']);
  assert.equal(R.timeOf(0, '@tick'), 0);
  assert.equal(R.timeOf(0, '@tick#3'), 1.5);
  assert.equal(R.timeOf(0, '@tick#3+0.1'), 1.6, 'the engine adds the offset');
  assert.equal(R.timeOf(0, '@tick#3.end'), 1.6);
  assert.equal(R.timeOf(0, '@tick.end#3-0.1'), 1.5, 'either order here too');
  assert.equal(R.timeOf(0, '@tick:fast#3'), 0.5, "'@head:arg' hands the head an argument");
  assert.deepEqual(load.plain(calls[1]), { arg: '', i: 0, nth: 3, n: 3, end: false, off: 0, words: 5, near: null, spec: '@tick#3' });
  assert.deepEqual(load.plain(calls[2]), { arg: '', i: 0, nth: 3, n: 3, end: false, off: 0.1, words: 5, near: null, spec: '@tick#3+0.1' });
  assert.equal(calls[5].arg, 'fast');
  // scene 1 does not say "tick": the count, and no talk of a spoken word
  assert.equal(message(() => R.timeOf(0, '@tick#9')), "scene 1: the anchor \"@tick#9\" names nothing: this scene has 6 '@tick' events (#1–#6)");
  // without a narration too: a head needs no words
  const plain = load({ meta: { scenes: 3, sceneDuration: 4 }, modules: false });
  plain.anchors.define('half', (arg, ctx) => (ctx.i == null ? ctx.DURATION : ctx.DURS[ctx.i]) / 2);
  assert.equal(plain.timeOf(1, '@half+0.5'), 2.5);
  assert.equal(plain.timeAt('@half'), 6);
  // names: one lower-case word, never start / end
  for (const bad of ['Start', 'start', 'end', 'two words', '9lives', '', 'a.b'])
    assert.match(message(() => R.anchors.define(bad, () => 0)), /cannot be an anchor head — use one lower-case word other than start \/ end/, bad);
  assert.match(message(() => R.anchors.define('ok', 3)), /fn must be a function/);
});

test("anchors: '@beat' and '@bar' are reserved — an error that says what is missing, never a search for the spoken word", () => {
  const R = bare();
  assert.equal(
    message(() => R.timeOf(3, '@beat')),
    "scene 4: the anchor \"@beat\" needs a beat grid — no module of this build provides '@beat' (modules/beats.js does, from the score's tempo or a //@beats manifest) — the spoken word \"beat\" is '@\"beat\"'",
    'scene 4 does say "beat": the head still wins',
  );
  assert.match(message(() => R.timeOf(0, '@bar#2+0.1')), /^scene 1: the anchor "@bar#2\+0\.1" needs a beat grid — .* — the spoken word "bar" is '@"bar"#2\+0\.1'$/);
  assert.match(message(() => R.timeOf(0, '@beat~@ice')), /^scene 1: the anchor "@beat~@ice" needs a beat grid/);
  assert.match(message(() => R.timeAt('@beat#12')), /^the anchor "@beat#12" needs a beat grid/);
  assert.equal(R.timeOf(3, '@"beat"'), 1.3);
  // once a module registers it, it resolves — and a module can reserve a name of its own
  R.anchors.define('beat', (arg, ctx) => (ctx.nth - 1) * 0.5);
  assert.equal(R.timeOf(3, '@beat#3'), 1);
  R.anchors.reserve('drop', 'needs a //@beats manifest with sections');
  assert.equal(message(() => R.timeOf(0, '@drop')), 'scene 1: the anchor "@drop" needs a //@beats manifest with sections — the spoken word "drop" is \'@"drop"\'');
});

test("anchors: '@head~@anchor' is the head's event nearest to a time", () => {
  const R = bare();
  R.anchors.define('tick', (arg, ctx) => {
    const t = (ctx.nth - 1) * 0.75,
      limit = ctx.i == null ? ctx.DURATION : ctx.DURS[ctx.i];
    return t < limit ? t : undefined;
  });
  // scene 1 ticks at 0, 0.75, 1.5, 2.25, 3, 3.75
  assert.equal(R.timeOf(0, '@tick~@ice'), 0.75, '"ice" starts at 0.9');
  assert.equal(R.timeOf(0, '@tick~@ice#2'), 2.25, 'the second "ice" starts at 2.0');
  assert.equal(R.timeOf(0, '@tick~@ice#2.end'), 2.25, '… and ends at 2.2');
  assert.equal(R.timeOf(0, '@tick~@lighter.end'), 3, '3.2');
  assert.equal(R.timeOf(0, '@tick~@ice+0.1'), 0.85, 'the offset is applied after the snap: the tick nearest to "ice", then +0.1');
  assert.equal(R.timeOf(0, '@tick~@end'), 3.75);
  assert.equal(R.timeOf(0, '@tick~@start'), 0);
  assert.equal(R.timeOf(0, '@tick~1.125'), 0.75, 'a tie keeps the earlier event; plain seconds work as the target');
  assert.equal(R.timeOf(0, '@tick ~ @ice'), 0.75);
  // at video level: the tick nearest to a global time (ticks every 0.75 s over the 19 s)
  assert.equal(R.timeAt('@tick~2:@lock'), 6, '"lock" is at 6.0 s');
  assert.equal(R.timeAt('@tick~2:@lock.end-0.1'), 5.9, '6.3 → the tick at 6.0, then −0.1');
  assert.equal(R.timeAt('2:@tick~@lock'), 6.25, 'inside scene 2 the ticks start with the scene: 4 + 2.25');
  // a head may answer '~' itself (to look past the scene's own events)
  R.anchors.define('edge', () => 0).near = (T, arg, ctx) => (T < ctx.DURS[ctx.i] / 2 ? -0.5 : ctx.DURS[ctx.i] + 0.5);
  assert.equal(R.timeOf(0, '@edge~@ice'), -0.5);
  assert.equal(R.timeOf(0, '@edge~@lighter+1'), 5.5);
  const FORM = ' (the form is @phrase[#n][.end][±seconds])';
  assert.equal(message(() => R.timeOf(0, '@ice~@floats')), `scene 1: cannot read the anchor "@ice~@floats" — '~' takes the event of an anchor head that is nearest to a time, and "ice" is not one (heads: tick, edge, beat, bar) — did you mean '@tick~@floats'?${FORM}`);
  assert.equal(message(() => R.timeOf(0, '@start~@floats')), `scene 1: cannot read the anchor "@start~@floats" — '~' takes the event of an anchor head that is nearest to a time, and "start" is not one (heads: tick, edge, beat, bar) — did you mean '@tick~@floats'?${FORM}`);
  assert.equal(message(() => R.timeOf(0, '@tick#2~@floats+0.1')), `scene 1: cannot read the anchor "@tick#2~@floats+0.1" — with '~' the head takes no '#2': the time after the '~' picks its event — did you mean '@tick~@floats+0.1'?${FORM}`);
  assert.equal(message(() => R.timeOf(0, '@tick~')), `scene 1: cannot read the anchor "@tick~" — nothing follows the '~' — did you mean '@tick~@word'?${FORM}`);
  assert.equal(message(() => R.timeOf(0, '@tick~@lightr')), 'scene 1: the word anchor "@lightr" (after the \'~\' of "@tick~@lightr") matches nothing in its narration "Ice floats. Ice is lighter." — closest: \'@lighter\'', 'the target is an anchor like any other, and its error names the whole anchor');
});

test('Reel.timeAt: global seconds from every form of a global time spec', () => {
  const R = fresh(),
    at = R.timeAt;
  assert.deepEqual(load.plain(R.SCENE_STARTS), [0, 4, 9, 13, 19]);
  assert.equal(at(12.5), 12.5);
  assert.equal(at(0), 0);
  assert.equal(at(-1), -1, 'a number is taken as it is');
  assert.equal(at('12.5'), 12.5);
  assert.equal(at('2:@lock'), 6, 'scene 2, counted from 1');
  assert.equal(at('2:@lock.end+0.2'), 6.5);
  assert.equal(at('2:@tiny molecules#1.end'), 5.9);
  assert.equal(at(' 2 : @lock '), 6);
  assert.equal(at('1:@ice#2.end'), 2.2);
  assert.equal(at('4:@"beat"'), 14.3);
  assert.equal(at('3:1.5'), 10.5, 'scene 3, 1.5 s in');
  assert.equal(at('4:0'), 13);
  assert.equal(at('2:@start'), 4);
  assert.equal(at('2:@end-0.5'), 8.5);
  assert.equal(at('@start'), 0, "the video's first instant");
  assert.equal(at('@start+2'), 2);
  assert.equal(at('@end'), 19, "the video's last instant");
  assert.equal(at('@end-0.5'), 18.5);
  // a bare word at video level: fine while exactly one scene says it
  assert.equal(at('@lock'), 6);
  assert.equal(at('@lock.end+0.2'), 6.5);
  assert.equal(at('@ice#2'), 2, 'only scene 1 says "ice" (twice): #n counts inside it');
  assert.equal(at('@the#2.end'), 15.7, 'only scene 4 says "the"');
  assert.equal(at('@"beat"'), 14.3);
  // it is exactly STARTS[n − 1] + timeOf(n − 1, …): an sfx written either way lands on the same sample
  assert.equal(at('2:@together.end'), R.SCENE_STARTS[1] + R.timeOf(1, '@together.end'));
  // a registered head at video level is asked with ctx.i === null and answers in global seconds
  R.anchors.define('tick', (arg, ctx) => (ctx.i == null ? 100 : 0) + ctx.nth * 0.5);
  assert.equal(at('@tick#12'), 106);
  assert.equal(at('@tick#12-0.25'), 105.75);
  assert.equal(at('3:@tick#2'), 10, 'with a scene in front it is that scene\'s own');
});

test('Reel.timeAt: what it refuses, and what it says', () => {
  const R = fresh(),
    at = s => message(() => R.timeAt(s)),
    forms = "use seconds on the video's timeline, 'N:@word' or 'N:seconds' (scene N, counted from 1), '@start' or '@end'";
  assert.equal(at('@molecules'), 'cannot read the time "@molecules" — scenes 2 and 4 say "molecules": at video level name the scene, \'2:@molecules\' or \'4:@molecules\'');
  assert.equal(at('@the#3'), 'scene 4: the word anchor "@the#3" matches nothing in its narration "Feel the beat, start to end: the top-10 U.S. molecules." — "the" is said 2 times in this scene, so there is no #3 (use #1–#2)', 'one scene says it: its own error');
  assert.equal(at('@zebra'), "cannot read the time \"@zebra\" — no scene says \"zebra\"; at video level a word anchor is 'N:@word', scene N counted from 1");
  assert.equal(at('@molecule'), "cannot read the time \"@molecule\" — no scene says \"molecule\" (closest: '2:@molecules', '4:@molecules'); at video level a word anchor is 'N:@word', scene N counted from 1");
  // a misspelt anchor at video level gets the same diagnosis as inside a scene — and the scene(s) the right spelling is in
  assert.equal(at('@lock.ends'), "cannot read the time \"@lock.ends\" — '.ends' is not a modifier (there are '.end' and '.start') — did you mean '@lock.end'? (the form is @phrase[#n][.end][±seconds])");
  assert.equal(at('@molecules+0.2.end'), "cannot read the time \"@molecules+0.2.end\" — the offset +0.2 must come last — did you mean '2:@molecules.end+0.2' or '4:@molecules.end+0.2'? (the form is @phrase[#n][.end][±seconds])");
  assert.equal(at('@zebra.ends'), "cannot read the time \"@zebra.ends\" — no scene says \"zebra.ends\"; at video level a word anchor is 'N:@word', scene N counted from 1", 'nothing to suggest: no scene says the corrected spelling either');
  assert.equal(at('5:@ice'), 'cannot read the time "5:@ice" — there is no scene 5: the video has 4 scenes, counted from 1');
  assert.equal(at('0:@ice'), 'cannot read the time "0:@ice" — there is no scene 0: the video has 4 scenes, counted from 1');
  assert.equal(at('2:@ice'), 'scene 2: the word anchor "@ice" matches nothing in its narration "Tiny molecules lock together." — scene 1 says it: an anchor hears only the words of its own scene');
  assert.equal(at('2:@lock+0.3.end'), "scene 2: cannot read the anchor \"@lock+0.3.end\" — the offset +0.3 must come last — did you mean '@lock.end+0.3'? (the form is @phrase[#n][.end][±seconds])");
  assert.equal(at('2:soon'), "scene 2: cannot read the time \"soon\" — use seconds or a word anchor such as '@gravity'");
  assert.equal(at('@end#2'), "cannot read the anchor \"@end#2\" — '@end' is the video's last instant and takes only an offset — did you mean '@end'? — the spoken word \"end\" is '@\"end\"#2' (the form is @phrase[#n][.end][±seconds])");
  assert.equal(at('soon'), `cannot read the time "soon" — ${forms}`);
  assert.equal(at(''), `cannot read the time "" — ${forms}`);
  assert.equal(at(null), `cannot read the time null — ${forms}`);
  assert.equal(at(undefined), `cannot read the time undefined — ${forms}`);
  assert.equal(at(NaN), `cannot read the time NaN — ${forms}`);
  assert.equal(at({}), `cannot read the time [object Object] — ${forms}`);
  // a clock's two-digit seconds ('9:00', '1:05') could be minutes:seconds or scene:seconds — refused, with both spellings
  assert.equal(at('2:00'), "cannot read the time \"2:00\" — \"00\" is written like a clock's seconds, but 'N:…' is scene N and the seconds into it: for the start of scene 2 write '2:0' or '2:@start'; for 2 min 0 s on the video's timeline write seconds: 120");
  assert.equal(at('2:03'), "cannot read the time \"2:03\" — \"03\" is written like a clock's seconds, but 'N:…' is scene N and the seconds into it: for 3 s into scene 2 write '2:3'; for 2 min 3 s on the video's timeline write seconds: 123");
  assert.equal(at('3:02.5'), "cannot read the time \"3:02.5\" — \"02.5\" is written like a clock's seconds, but 'N:…' is scene N and the seconds into it: for 2.5 s into scene 3 write '3:2.5'; for 3 min 2.5 s on the video's timeline write seconds: 182.5");
  assert.equal(at('3:07'), "cannot read the time \"3:07\" — \"07\" is written like a clock's seconds, and scene 3 lasts only 4 s: for 3 min 7 s on the video's timeline write seconds: 187; for the end of scene 3 write '3:@end'", 'no scene reading: the clock alone');
  assert.equal(at('9:00'), 'cannot read the time "9:00" — there is no scene 9 (the video has 4 scenes, counted from 1), and "00" is written like a clock\'s seconds: for 9 min 0 s on the video\'s timeline write seconds: 540');
  // seconds past the scene's end would land in a later scene (or were a clock): refused; its end itself is fine
  assert.equal(at('2:10'), "cannot read the time \"2:10\" — scene 2 lasts 5 s, so 10 s into it is past its end: for its last instant write '2:@end'; for a time on the video's timeline write seconds (10, or 130 for 2 min 10 s)");
  assert.equal(R.timeAt('2:5'), 9, "scene 2's last instant, in seconds");
  assert.equal(R.timeAt('2:0'), 4);
  assert.equal(R.timeAt('2:0.50'), 4.5, 'a leading 0 before the point is plain seconds');
  assert.equal(R.timeAt('2:@end+0.5'), 9.5, 'an anchor with an offset is not judged by this rule');
  const plain = load({ meta: { scenes: 3, sceneDuration: 4 } });
  assert.equal(plain.timeAt('2:1.5'), 5.5);
  assert.equal(plain.timeAt('@end-1'), 11);
  assert.equal(message(() => plain.timeAt('@ice')), 'the word anchor "@ice" needs a narration manifest — run `reely narrate` and set //@narration');
});

test('Reel.anchors.where: global seconds → the scene and the time in it, for messages', () => {
  const R = fresh();
  assert.deepEqual(load.plain(R.anchors.where(10.5)), { scene: 3, local: 1.5, spec: '3:1.5', text: 'scene 3 · 1.50 s' });
  assert.deepEqual(load.plain(R.anchors.where(4)), { scene: 2, local: 0, spec: '2:0', text: 'scene 2 · 0.00 s' }, 'a boundary belongs to the scene that starts there');
  assert.equal(R.anchors.where(0).text, 'scene 1 · 0.00 s');
  assert.equal(R.anchors.where(99).text, 'scene 4 · 6.00 s', 'clamped to the video');
  for (const T of [0, 0.9, 3.999, 6.3, 12.25, 18.5]) assert.equal(R.timeAt(R.anchors.where(T).spec), T, `where(${T}).spec reads back`);
});

test('Reel.anchors.parse: the parts of an anchor and its canonical spelling', () => {
  const R = fresh(),
    canon = s => R.anchors.parse(s).canonical;
  assert.deepEqual(load.plain(R.anchors.parse('@tiny molecules .end #2 - 0.25')), { phrase: 'tiny molecules', quoted: false, nth: 2, edge: 'end', off: -0.25, near: null, canonical: '@tiny molecules#2.end-0.25' });
  assert.equal(canon('@ice.end#2+0.3'), '@ice#2.end+0.3');
  assert.equal(canon('@ice.start'), '@ice');
  assert.equal(canon('@"beat".END'), '@"beat".end');
  assert.equal(canon('@beat~@ice.end#2 +0.1'), '@beat~@ice.end#2+0.1');
  assert.equal(R.anchors.FORM, '@phrase[#n][.end][±seconds]');
  assert.match(message(() => R.anchors.parse('ice')), /an anchor starts with '@'/);
  assert.match(message(() => R.anchors.parse('@ice+')), /the '\+' has no seconds after it/);
});

test('sfx: `scene` counts from 0 and stays so; without it `at` is a global time spec', () => {
  const R = fresh(),
    t = e => R.anchors.sfxTime(e);
  assert.equal(t({ scene: 1, at: '@lock', fx: 'pop' }), 6);
  assert.equal(t({ scene: 1, at: '@lock#1.end', fx: 'pop' }), 6.3);
  assert.equal(t({ scene: 1, at: 2.5 }), 6.5);
  assert.equal(t({ scene: 1, t: 2.5 }), 6.5);
  assert.equal(t({ scene: 0 }), 0, 'no time: the start of the scene, as before');
  assert.equal(t({ t: 7.25 }), 7.25);
  assert.equal(t({ at: 7.25 }), 7.25);
  assert.equal(t({ at: '2:@lock' }), 6, 'the global form: scenes from 1');
  assert.equal(t({ at: '2:@lock' }), t({ scene: 1, at: '@lock' }));
  assert.equal(t({ at: '@end-1' }), 18);
  assert.equal(message(() => t({ scene: 4, at: '@ice' })), "`scene: 4` is outside 0–3 — in sfx `scene` counts from 0 (the global form counts from 1: { at: '5:@word' })");
  assert.equal(message(() => t({ scene: 1, at: '2:@lock' })), "`scene: 1` and the global time \"2:@lock\" both name a scene — keep one: { scene: 1, at: '@lock' } (0-based) or { at: … } alone ('N:…', scenes from 1)");
  assert.match(message(() => t({ fx: 'pop' })), /^cannot read the time undefined/);
});

test('audit: every time in the whole video is resolved at build time — any key, both levels; text is left alone', () => {
  const R = fresh(),
    audit = v => load.plain(R.anchors.audit(v));
  // nothing to report: good anchors under known and unknown keys, text that starts with '@', rows of keyframes
  assert.deepEqual(
    audit({
      thesis: '@everyone floats',
      titles: ['@ice', '', '', ''],
      captions: [['@word', 0, 1]],
      scenes: [
        { title: '@title', say: '@say this', block: { type: 'figure', label: '@label', note: '@note', badge: '@b', at: '@ice#2.end', badgeAt: '@lighter' }, camera: [['@start', { zoom: 1 }], ['@ice#2', { zoom: 1.4, look: 'figure' }, 'ioCubic']], land: '@floats' }, // prettier-ignore
        { title: { text: '@handle', at: '@tiny' }, actor: { pose: [['@start', 'idle'], ['@lock.end', 'point']], enter: '@tiny-0.4', from: 'left' }, anything: { deep: [{ er: '@together.end' }] } },
        { shot: 'penguin on snow, rack focus on @nothing' },
        { blocks: [{ type: 'timeline', events: [{ when: '@1969', label: '@then', at: '@"beat"' }] }] },
      ],
      sfx: [{ scene: 0, at: '@ice', fx: 'pop' }, { at: '2:@lock', fx: 'pop' }, { t: 3, fx: 'pop' }], // prettier-ignore
      tracks: [{ id: '@logo', text: '@reely', from: '2:@lock', to: '@end-1', keys: { x: [['1:@ice', 0], ['3:1.5', 100, 'ioCubic'], [12, 200]] } }], // prettier-ignore
      rewind: '@lock',
      mix: { lanes: { music: [['@start', -6], ['4:@"end"', 0]] }, mute: [['2:0.5', '2:@lock', 'music']] }, // prettier-ignore
      beats: { hook: { title: { at: '@nowhere' } } }, // a table keyed by beat id has no scene: not judged
      format: '16:9',
    }),
    [],
  );
  // 'N:seconds' is also how a clock time looks. In a scene it is judged only under the keys that hold nothing but times …
  assert.deepEqual(
    audit({ scenes: [{ clock: { from: '9:00', to: '17:30', rows: [['9:00', 'open'], ['12:30', 'lunch']] }, block: { type: 'figure', at: '2:1.5' } }, {}, {}, {}] }), // prettier-ignore
    ["scene 1 block 1 (figure).at: cannot read the time \"2:1.5\" — a time inside a scene is scene-local: write '1.5', or move it into scene 2 (the form 'N:…' names a scene from the video level: tracks, mix lanes, an sfx without `scene`)"],
  );
  // … and at video level where a time is expected: a key that names one, the first cell of a keyframe row
  assert.deepEqual(audit({ scenes: [{}, {}, {}, {}], opening: '9:00', ratio: '16:9', from: '9:00', keys: [['2:1.5', 0], ['12:30', 1]] }), [
    'from: cannot read the time "9:00" — there is no scene 9 (the video has 4 scenes, counted from 1), and "00" is written like a clock\'s seconds: for 9 min 0 s on the video\'s timeline write seconds: 540',
    'keys[1][0]: cannot read the time "12:30" — there is no scene 12 (the video has 4 scenes, counted from 1), and "30" is written like a clock\'s seconds: for 12 min 30 s on the video\'s timeline write seconds: 750',
  ]);
  const found = audit({
    scenes: [
      { block: { type: 'figure', at: '@ice+0.3#2', steps: [{ at: '@nope' }], land: '@ice#3' }, camera: [['@lightr', { zoom: 2 }]], tension: [['@end#2', 1]], cue: '2:@lock' }, // prettier-ignore
      { title: { text: 'x', at: '@tinny' }, actor: { pose: [['@lok', 'point']], enter: '@tiny+' } },
      {},
      {},
    ],
    titles: [{ text: 'older shape', at: '@icy' }],
    sfx: [{ scene: 9, at: '@ice' }, { at: '9:@ice' }, { scene: 0, at: '@nope' }, {}], // prettier-ignore
    tracks: [{ from: '@molecules', to: '2:@lock.ends', keys: { x: [['7:1.5', 0], ['@zebra', 1]] } }], // prettier-ignore
    rewind: '5:2',
    mix: { mute: [['@end+', '@end']] },
    beats: [{}, { title: { at: '@tiny#4' } }],
  });
  const lines = [
    "scene 1 block 1 (figure).at: cannot read the anchor \"@ice+0.3#2\" — the offset +0.3 must come last — did you mean '@ice#2+0.3'? (the form is @phrase[#n][.end][±seconds])",
    'scene 1 block 1 (figure).steps[0].at: the word anchor "@nope" matches nothing in its narration "Ice floats. Ice is lighter."',
    'scene 1 block 1 (figure).land: the word anchor "@ice#3" matches nothing in its narration "Ice floats. Ice is lighter." — "ice" is said 2 times in this scene, so there is no #3 (use #1–#2)',
    'scene 1 camera[0][0]: the word anchor "@lightr" matches nothing in its narration "Ice floats. Ice is lighter." — closest: \'@lighter\'',
    "scene 1 tension[0][0]: cannot read the anchor \"@end#2\" — '@end' is the scene's last instant and takes only an offset — did you mean '@end'? — the spoken word \"end\" is '@\"end\"#2' (the form is @phrase[#n][.end][±seconds])",
    "scene 1 cue: cannot read the time \"2:@lock\" — a time inside a scene is scene-local: write '@lock', or move it into scene 2 (the form 'N:…' names a scene from the video level: tracks, mix lanes, an sfx without `scene`)",
    'scene 1 title.at: the word anchor "@icy" matches nothing in its narration "Ice floats. Ice is lighter." — closest: \'@Ice\'',
    'scene 2 title.at: the word anchor "@tinny" matches nothing in its narration "Tiny molecules lock together." — closest: \'@Tiny\'',
    'scene 2 actor.pose[0][0]: the word anchor "@lok" matches nothing in its narration "Tiny molecules lock together." — closest: \'@lock\'',
    "scene 2 actor.enter: cannot read the anchor \"@tiny+\" — the '+' has no seconds after it — did you mean '@tiny' or '@tiny+0.3'? (the form is @phrase[#n][.end][±seconds])",
    "sfx[0]: `scene: 9` is outside 0–3 — in sfx `scene` counts from 0 (the global form counts from 1: { at: '10:@word' })",
    'sfx[1]: cannot read the time "9:@ice" — there is no scene 9: the video has 4 scenes, counted from 1',
    'sfx[2]: scene 1: the word anchor "@nope" matches nothing in its narration "Ice floats. Ice is lighter."',
    "sfx[3]: cannot read the time undefined — use seconds on the video's timeline, 'N:@word' or 'N:seconds' (scene N, counted from 1), '@start' or '@end'",
    'tracks[0].from: cannot read the time "@molecules" — scenes 2 and 4 say "molecules": at video level name the scene, \'2:@molecules\' or \'4:@molecules\'',
    "tracks[0].to: scene 2: cannot read the anchor \"@lock.ends\" — '.ends' is not a modifier (there are '.end' and '.start') — did you mean '@lock.end'? (the form is @phrase[#n][.end][±seconds])",
    'tracks[0].keys.x[0][0]: cannot read the time "7:1.5" — there is no scene 7: the video has 4 scenes, counted from 1',
    "tracks[0].keys.x[1][0]: cannot read the time \"@zebra\" — no scene says \"zebra\"; at video level a word anchor is 'N:@word', scene N counted from 1",
    'rewind: cannot read the time "5:2" — there is no scene 5: the video has 4 scenes, counted from 1',
    "mix.mute[0][0]: cannot read the anchor \"@end+\" — the '+' has no seconds after it — did you mean '@end' or '@end+0.3'? (the form is @phrase[#n][.end][±seconds])",
    'beats[1].title.at: the word anchor "@tiny#4" matches nothing in its narration "Tiny molecules lock together." — "tiny" is said once in this scene, so there is no #4 (write \'@tiny\')',
  ];
  assert.deepEqual(found.slice().sort(), lines.slice().sort());
});

test('audit: a finding another validator already reported is not repeated; everything else is appended', () => {
  const R = fresh(),
    video = {
      scenes: [{ blocks: [{ type: 'flow', steps: [{ label: 'a', at: '@nope' }, { label: 'b', at: '@nope' }] }], actor: { pose: [['@lok', 'point']] }, shot: { focus: [['@blur', 'subject']] }, camera: [['@nope', {}]] }, {}, {}, {}], // prettier-ignore
      sfx: [{ scene: 0, at: '@nope', fx: 'pop' }],
    },
    nope = 'the word anchor "@nope" matches nothing in its narration "Ice floats. Ice is lighter."',
    prior = [
      `scene 1 block 1 (flow).steps[0].at: ${nope}`, // blocks.js, word for word
      'scene 1 actor.pose: the word anchor "@lok" matches nothing in its narration "Ice floats. Ice is lighter."', // blocks.js: the path is shorter
      'scene 1 shot.focus: the word anchor "@blur" matches nothing in its narration "Ice floats. Ice is lighter."', // styles/realistic.js
      `sfx[0]: scene 1: ${nope}`,
      'scene 1: unknown block type "flow"', // not an anchor finding: kept, never matched
    ],
    all = load.plain(R.anchors.audit(video, prior));
  assert.deepEqual(all.slice(0, prior.length), prior, 'the lines it was given come first, untouched');
  assert.deepEqual(all.slice(prior.length), [`scene 1 block 1 (flow).steps[1].at: ${nope}`, `scene 1 camera[0][0]: ${nope}`], 'the same anchor in another place is its own finding');
  // one spec object used by two scenes is read in both: each scene hears only its own words
  const cam = [['@start', { zoom: 1 }], ['@lock', { zoom: 1.4 }]], // prettier-ignore
    loop = { self: null, at: '@lock' };
  loop.self = loop; // … and an object that contains itself is walked once
  assert.deepEqual(load.plain(R.anchors.audit({ scenes: [{ camera: cam }, { camera: cam, extra: loop }, {}, {}] })), [
    'scene 1 camera[1][0]: the word anchor "@lock" matches nothing in its narration "Ice floats. Ice is lighter." — scene 2 says it: an anchor hears only the words of its own scene',
  ]);
  assert.deepEqual(load.plain(R.blocks.validate(video)).filter(l => /sfx/.test(l)), [], "blocks.validate leaves sfx to the audit: one line, the audit's");
});

test('audit: anchors written in draw() / setup() code are read from the source and resolved, reported as "in draw()"', () => {
  const R = fresh(),
    shared = function (ctx, S) {
      S.seg('@lock', '@together.end'); // scene 2's words: fine wherever one of its scenes says them
    },
    found = load.plain(
      R.anchors.audit({
        scenes: [
          {
            draw(ctx, S) {
              const k = S.seg('@ice.end#2', '@lightr', 'ioCubic') * S.vis('@start', '@end-0.1'); // one typo, three good anchors
              S.text(ctx, '@handle', 540, 900, { k: S.spring('@ice+0.3#2') });
              return S.keys([['@start', 0], [k ? '@floats' : '@sinks', 1]]) + S.at('@' + 'computed') + S.at(`@${k}`) + list.at(-1) + S.at('@ice'); // '@ice#9' in a comment is not code
            },
            setup(S) {
              return { t: S.at("@ice.ends"), u: Reel.timeOf(1, '@lock'), v: Reel.timeOf(S.i, '@zebra'), w: Reel.timeAt('9:@ice'), x: Reel.timeAt('2:@lock') };
            },
            block: { type: 'figure', draw: (ctx, S, box, k) => S.spring('@ice#3') },
          },
          { draw: shared },
          function (ctx, S) {
            S.at('@anything');
          },
          { draw: shared },
        ],
        tracks: [{ draw: (ctx, K) => K.S.at('@lock') + K.S.seg('@zebra', '@ice') + Reel.timeAt('@molecules') }],
      }),
    );
  assert.deepEqual(found.slice().sort(), [
    'scene 1, in draw(): S.seg(\'@lightr\') — the word anchor "@lightr" matches nothing in its narration "Ice floats. Ice is lighter." — closest: \'@lighter\'',
    "scene 1, in draw(): S.spring('@ice+0.3#2') — cannot read the anchor \"@ice+0.3#2\" — the offset +0.3 must come last — did you mean '@ice#2+0.3'? (the form is @phrase[#n][.end][±seconds])",
    'scene 1, in draw(): S.keys(\'@sinks\') — the word anchor "@sinks" matches nothing in its narration "Ice floats. Ice is lighter."',
    "scene 1, in setup(): S.at('@ice.ends') — cannot read the anchor \"@ice.ends\" — '.ends' is not a modifier (there are '.end' and '.start') — did you mean '@ice.end'? (the form is @phrase[#n][.end][±seconds])",
    'scene 1, in setup(): timeOf(\'@zebra\') — it resolves in none of the scenes that could read it — scene 1: the word anchor "@zebra" matches nothing in its narration "Ice floats. Ice is lighter."',
    'scene 1, in setup(): timeAt(\'9:@ice\') — cannot read the time "9:@ice" — there is no scene 9: the video has 4 scenes, counted from 1',
    'scene 1 block 1 (figure), in draw(): S.spring(\'@ice#3\') — the word anchor "@ice#3" matches nothing in its narration "Ice floats. Ice is lighter." — "ice" is said 2 times in this scene, so there is no #3 (use #1–#2)',
    'scene 3, in draw(): S.at(\'@anything\') — the word anchor "@anything" matches nothing in its narration "" — this scene says nothing',
    'tracks[0], in draw(): S.seg(\'@zebra\') — it resolves in none of the scenes that could read it — scene 1: the word anchor "@zebra" matches nothing in its narration "Ice floats. Ice is lighter."',
    'tracks[0], in draw(): timeAt(\'@molecules\') — cannot read the time "@molecules" — scenes 2 and 4 say "molecules": at video level name the scene, \'2:@molecules\' or \'4:@molecules\'',
  ].sort()); // prettier-ignore
});

test('scan: which string literals of a piece of code are anchors', () => {
  const R = fresh(),
    scan = src => load.plain(R.anchors.scan(src)).map(a => `${a.call} ${a.spec}`);
  assert.deepEqual(scan("S.at('@a'); S.seg(\"@b\", `@c`, 'ioCubic'); S.vis('@d', 2); S.spring('@e', { k: 1 }); S.keys([['@f', 0], [1.5, 1], ['@g', 2, 'outBack']])"), ['at @a', 'seg @b', 'seg @c', 'vis @d', 'spring @e', 'keys @f', 'keys @g']); // prettier-ignore
  assert.deepEqual(scan("Reel.timeOf(S.i, '@h'); timeOf(0, '@i'); Reel.timeAt('3:@j'); R.timeAt('2:1.5'); Reel.timeAt(12)"), ['timeOf @h', 'timeOf @i', 'timeAt 3:@j', 'timeAt 2:1.5']);
  assert.deepEqual(scan("S.seg(S.at('@in') + 0.2, cond ? '@yes' : '@no')"), ['at @in', 'seg @yes', 'seg @no'], 'nested calls and both arms of a choice');
  assert.deepEqual(scan("S.at('@' + name); S.at('@a' + n); S.at(pre + '@b'); S.at(`@${w}.end`)"), [], 'a string that is glued together is not a literal anchor');
  assert.deepEqual(scan("// S.at('@comment')\n/* S.seg('@block', '@comment') */ S.at(x)"), [], 'comments');
  assert.deepEqual(scan("S.text(ctx, '@handle', 0, 0); label('@x'); list.at(-1); Object.keys(o); at('@bare'); S.at(t, '3:1.5')"), [], 'text, other calls, a bare at(), a non-anchor string');
  assert.deepEqual(scan("S.at('@it\\'s'); S.at(\"@say \\\"hi\\\"\")"), ["at @it's", 'at @say "hi"'], 'escapes inside a literal');
  assert.deepEqual(scan("S . at ( '@spaced' ) ; S\n  .seg('@multi',\n    '@line')"), ['at @spaced', 'seg @multi', 'seg @line']);
  assert.deepEqual(scan("S.at('@twice'); S.at('@twice')"), ['at @twice'], 'once per call and anchor');
  // a quote inside a regular expression opens no string: what follows is still read as code, and a string as a string
  assert.deepEqual(scan("const re = /['\"]@x/; if (re.test(s)) return; S.text(ctx, \"S.at('@text')\", 0, 0); S.spring('@after')"), ['spring @after'], 'a regex literal with a quote in it');
  assert.deepEqual(scan("list.filter(w => /it's/.test(w)); S.at('@a'); return /[/']/.test(x) ? S.at('@b') : a / b / S.at('@c')"), ['at @a', 'at @b', 'at @c'], 'regex after =>, after return, a class with a slash; division is not one');
});

test('audit: the keys it takes for text cover every text parameter of the block catalog', () => {
  const R = fresh(),
    TEXT = /^(text|short text|a (small )?(heading|caption)|a word or two|what the number means)/, // how the catalog describes a parameter that is shown as words
    missing = [];
  for (const b of R.blocks.catalog()) for (const [k, about] of Object.entries(b.params || {})) if (TEXT.test(about) && !R.anchors.TEXT_KEYS.has(k)) missing.push(`${b.name}.${k}`);
  assert.deepEqual(missing, [], 'a block parameter that is text must be in Reel.anchors.TEXT_KEYS (Reel.anchors.text(key)), or a label that starts with "@" fails the build');
  for (const k of ['title', 'say', 'label', 'note', 'badge', 'vs', 'value', 'unit', 'prefix', 'suffix', 'when', 'sourceLabel', 'axis', 'text']) assert.ok(R.anchors.TEXT_KEYS.has(k), k);
  // a module adds its own — and the finding under a key no time is known to live in says how
  assert.deepEqual(load.plain(R.anchors.audit({ scenes: [{ lowerThird: '@nasa' }, {}, {}, {}], credit: ['@someone'] })), [
    'scene 1 lowerThird: the word anchor "@nasa" matches nothing in its narration "Ice floats. Ice is lighter." — if `lowerThird` holds text, not a time, say so before Reel.video: Reel.anchors.text(\'lowerThird\')',
    "credit[0]: cannot read the time \"@someone\" — no scene says \"someone\"; at video level a word anchor is 'N:@word', scene N counted from 1 — if `credit` holds text, not a time, say so before Reel.video: Reel.anchors.text('credit')",
  ]);
  R.anchors.text('lowerThird');
  assert.deepEqual(load.plain(R.anchors.audit({ scenes: [{ lowerThird: '@nasa' }, {}, {}, {}] })), []);
});

test('fixture: tests/anchor_orders.scene.js — both orders, in data and in code, with its real manifest', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(load.ROOT, 'tests/anchor_orders.narration.json'), 'utf8')),
    meta = { scenes: manifest.scenes.length, style: 'flat', narration: { scenes: manifest.scenes.map(s => ({ duration: s.duration, words: s.words })) } },
    R = load({ meta, files: ['tests/anchor_orders.scene.js'] });
  assert.deepEqual(load.plain(R.blocks.validate(R._video)), []);
  assert.deepEqual(load.plain(R.anchors.audit(R._video)), []);
  assert.equal(R.timeOf(0, '@ice#2.end'), R.timeOf(0, '@ice.end#2'));
  assert.equal(R.timeOf(0, '@ice #2 .end'), R.timeOf(0, '@ice.end#2'));
  assert.equal(R.timeOf(1, '@tiny gaps.end#2-0.4'), R.timeOf(1, '@tiny gaps#2.end-0.4'));
  assert.equal(R.anchors.sfxTime(R._video.sfx[1]), R.SCENE_STARTS[2] + R.timeOf(2, '@top.end-0.1'));
  // the two fixtures that must not build say why, anchor by anchor
  const bad = load({ meta, files: ['tests/anchor_bad.scene.js'] }),
    lines = load.plain(bad.anchors.audit(bad._video, bad.blocks.validate(bad._video)));
  assert.equal(lines.length, 13, lines.join('\n'));
  assert.equal(lines.filter(l => /did you mean/.test(l)).length, 6);
  const code = load({ meta, files: ['tests/anchor_bad_draw.scene.js'] });
  assert.equal(load.plain(code.anchors.audit(code._video, code.blocks.validate(code._video))).filter(l => /, in (draw|setup)\(\): /.test(l)).length, 4);
});
