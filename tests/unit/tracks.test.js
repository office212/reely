/**
 * tracks.test.js — modules/tracks.js without a browser: what a track's data means on the video's timeline (keyframes,
 * eases, global anchors, paths sampled by arc length, follow-through, cycles that close in a loop, the entrance and the
 * exit) and what the build says about a track it cannot use. The pixels — a track that does not jump at a cut, the same
 * picture in both scenes of a dissolve, the layout QA — are measured by tests/browser/tracks.py.
 * Run with `reely selftest tracks` (or `node --test tests/unit/tracks.test.js`).
 */
'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  load = require('./_load');

// four scenes of 3 s, with words to anchor to (scene 2 says "the sun falls")
const META = {
  scenes: 4,
  narration: {
    scenes: [
      { duration: 3, words: [['One', 0.9, 1.2], ['path.', 1.3, 1.8]] },
      { duration: 3, words: [['The', 3.9, 4.0], ['sun', 4.05, 4.4], ['falls.', 4.5, 5.0]] },
      { duration: 3, words: [['Two', 6.9, 7.2], ['cuts.', 7.3, 7.9]] },
      { duration: 3, words: [['Done.', 9.9, 10.4]] },
    ],
  },
};
const R0 = load({ meta: META });
const env = (R, meta) => ({ timeAt: R.timeAt, timeOf: R.timeOf, DURATION: R.DURATION, SCENES: R.SCENES, meta: meta || {} });
const scenes = n => Array.from({ length: n }, () => ({ title: '' }));
/** Compile tracks against the 12 s fixture timeline; fail loudly on any problem. */
function set(tracks, meta, R = R0) {
  const s = R.tracks.compile({ scenes: scenes(4), tracks }, env(R, meta));
  assert.deepEqual(load.plain(s.problems), [], 'no problems expected');
  return s;
}
const problems = (tracks, meta, R = R0) => load.plain(R.tracks.compile({ scenes: scenes(4), tracks }, env(R, meta)).problems);
const one = (tracks, re) => {
  const p = problems(tracks);
  assert.ok(p.some(l => re.test(l)), `expected a problem matching ${re}, got:\n  ${p.join('\n  ')}`);
  return p.find(l => re.test(l));
};
const close = (got, want, tol, what) => assert.ok(Math.abs(got - want) <= tol, `${what}: ${got} — expected ${want} ± ${tol}`);

test('the timeline: 4 scenes of 3 s', () => {
  assert.equal(R0.DURATION, 12);
  assert.equal(R0.timeAt('2:@sun'), 4.05);
});

test('keyframes: constants, eases, global anchors, defaults, sorting and jumps', () => {
  const s = set([
    { id: 'a', object: 'sun', keys: { x: 300, y: [[0, 100], [10, 1100, 'linear']], alpha: [['2:@sun', 0], ['2:@falls', 1, 'linear']] } },
    { id: 'b', text: 'hi', keys: { x: [['@end', 900], [2, 100]] } }, // unsorted: sorted for you
    { id: 'c', object: 'moon', keys: { y: [[4, 0], [4, 500], [6, 600, 'linear']] } }, // two keys at one time: a jump
    { id: 'd', object: 'star' }, // no keys: the frame's centre
    { id: 'e', object: 'star', keys: { x: [[0, 0], [2, 100]] } }, // no ease: ioCubic, as S.keys
  ]);
  const at = (id, T) => s.state(id, T);
  assert.equal(at('a', 5).x, 300);
  assert.equal(at('a', 5).y, 600);
  assert.equal(at('a', -1).y, 100, 'held before the first key');
  assert.equal(at('a', 11).y, 1100, 'held after the last');
  close(at('a', 4.05).alpha, 0, 1e-9, 'alpha at 2:@sun');
  close(at('a', 4.5).alpha, 1, 1e-9, 'alpha at 2:@falls');
  close(at('a', (4.05 + 4.5) / 2).alpha, 0.5, 1e-9, 'alpha halfway, linear');
  assert.equal(at('b', 2).x, 100);
  assert.equal(at('b', 12).x, 900);
  close(at('b', 7).x, 100 + 800 * R0.ease.ioCubic(0.5), 1e-9, 'ioCubic between sorted keys');
  assert.equal(at('c', 4).y, 0, 'at the jump: the value before it');
  assert.equal(at('c', 4.0001).y, 500 + 100 * 0.00005, 'just after: the value after it');
  assert.deepEqual([at('d', 3).x, at('d', 3).y], [540, 960]);
  close(at('e', 1).x, 100 * R0.ease.ioCubic(0.5), 1e-9, 'default ease');
});

test('entrance and exit: pop at `from`, fade into `to`, none to the end of the video', () => {
  const s = set([
    { id: 'p', object: 'sun', from: 2, to: 8 },
    { id: 'n', object: 'sun', from: 1, enter: 'none' },
    { id: 'f', object: 'sun', from: 3, to: '3:@end', enter: { type: 'fade', dur: 1 }, exit: { type: 'pop', dur: 0.5 } },
  ]);
  const p = T => s.state('p', T);
  assert.equal(p(1.9).visible, false, 'before from');
  assert.equal(p(2).k, 0);
  close(p(2).scale, 0.72, 1e-9, 'pop starts small');
  close(p(2 + 0.45 / 2).k, 0.5, 1e-9, 'halfway into the 0.45 s entrance');
  assert.equal(p(3).k, 1);
  assert.equal(p(3).scale, 1);
  assert.equal(p(3).alpha, 1);
  close(p(8 - 0.35 / 2).exit, 0.5, 1e-9, 'halfway out of the 0.35 s exit');
  assert.ok(p(8 - 0.1).alpha < 1 && p(8 - 0.1).scale === 1, 'the default exit is a fade');
  assert.equal(p(8).visible, false, '`to` is not drawn (a track that ends before the video does)');
  assert.equal(s.state('n', 1).k, 1, "enter: 'none' is there on its first instant");
  assert.equal(s.state('n', 12).visible, true, 'a track to the end of the video: its last instant too, no exit');
  close(s.state('f', 3.5).alpha, R0.smooth(0.5), 1e-9, 'a 1 s fade-in');
  assert.equal(s.state('f', 3.5).scale, 1, 'a fade does not scale');
  assert.equal(s.state('f', 9 - 0.25).exit, 0.5, 'the exit ends at `to`');
});

test('a path: sampled by arc length, eased along, oriented to the direction of travel', () => {
  const s = set([
    { id: 'line', object: 'sun', path: [[100, 500], [700, 500]], along: [[0, 0], [12, 1, 'linear']], orient: true },
    { id: 'eased', object: 'sun', path: [[100, 500], [700, 500]] }, // along: from → to, ioSine
    { id: 'curve', object: 'sun', path: [[100, 1200], [500, 700], [900, 1200], [500, 1500]], along: [[0, 0], [12, 1, 'linear']] },
    { id: 'turn', object: 'star', path: [[200, 1000], [200, 600]], orient: true, keys: { rot: 0.5 } },
  ]);
  const L = T => s.state('line', T);
  close(L(6).x, 400, 0.01, 'half the time, half the way');
  assert.equal(L(6).y, 500);
  close(L(6).rot, 0, 1e-9, 'heading right');
  close(s.state('eased', 3).x, 100 + 600 * R0.ease.ioSine(0.25), 0.01, 'ioSine by default');
  close(s.state('turn', 6).rot, -Math.PI / 2 + 0.5, 1e-9, 'heading up, plus keys.rot');
  // arc length: equal steps in u are equal distances along the curve (a uniform parameter would bunch up at the corners)
  const pts = Array.from({ length: 49 }, (_, n) => s.state('curve', (n * 12) / 48)),
    gaps = pts.slice(1).map((p, n) => Math.hypot(p.x - pts[n].x, p.y - pts[n].y)),
    mean = gaps.reduce((a, b) => a + b) / gaps.length;
  assert.ok(gaps.every(g => Math.abs(g - mean) < mean * 0.03), `even spacing along the curve: ${gaps.map(g => g.toFixed(1)).join(' ')}`);
  close(pts[0].x, 100, 1e-6, 'starts on the first point');
  close(pts[48].y, 1500, 1e-6, 'ends on the last');
  close(s.state('curve', 4).x, s.state('curve', 4).x, 0, 'pure');
});

test('follow-through: a follower trails its leader by exactly `lag` and cuts corners', () => {
  const s = set([
    { id: 'lead', object: 'sun', keys: { x: [[0, 0], [12, 1200, 'linear']], y: [[0, 300], [6, 900, 'linear'], [12, 300, 'linear']] } },
    { id: 'tail', object: 'star', follow: { track: 'lead', lag: 0.25 }, keys: { y: 100 } },
    { id: 'now', object: 'star', follow: { track: 'lead', lag: 0 } },
    { id: 'chain', object: 'star', follow: 'tail' },
  ]);
  for (const T of [2, 3.3, 9.7]) {
    // (the taps reach back about 1 s: from 2 s on they see only straight stretches)
    // on a straight stretch the smoothed trail is the leader `lag` seconds ago, exactly
    close(s.state('tail', T).x, s.state('lead', T - 0.25).x, 1e-9, `x at ${T}`);
    close(s.state('tail', T).y, s.state('lead', T - 0.25).y + 100, 1e-9, `y at ${T} (+ its own offset)`);
    close(s.state('now', T).x, s.state('lead', T).x, 1e-9, `lag 0 at ${T}`);
  }
  // at the corner (6 s) the leader turns sharply; the follower rounds it: it never reaches the corner's 900
  assert.ok(s.state('tail', 6.25).y < 900 + 100 - 20, `the corner is cut: ${s.state('tail', 6.25).y}`);
  close(s.state('chain', 3).x, s.state('lead', 3 - 0.25 - 0.12).x, 1e-9, 'a follower of a follower adds the lags');
  assert.match(one([{ id: 'a', object: 'sun', follow: 'b' }, { id: 'b', object: 'sun', follow: 'a' }], /circle/), /a → b → a/);
  assert.match(one([{ id: 'a', object: 'sun', follow: 'ghost' }], /follow/), /there is no track 'ghost'/);
  assert.match(one([{ id: 'a', object: 'sun' }, { id: 'b', object: 'sun', follow: 'aa' }], /follow/), /did you mean 'a'\?/);
  assert.match(
    one([{ id: 'a', object: 'sun' }, { id: 'b', object: 'sun', follow: 'a' }, { id: 'c', object: 'sun', follow: 'b' }, { id: 'd', object: 'sun', follow: 'c' }], /chain/),
    /a chain of 4 followers \(d → c → b → a\) — at most 3/,
  );
});

test('cycles: additive, phase in cycles; in a loop video every period closes over the video', () => {
  const spec = [{ id: 'bob', object: 'sun', keys: { y: 800 }, cycle: { y: { amp: 40, period: 0.7 }, rot: { amp: 0.1, period: 2, phase: 0.25 } } }];
  const s = set(spec);
  close(s.state('bob', 0.175).y, 840, 1e-9, 'a quarter period: the top of the swing');
  close(s.state('bob', 0).rot, 0.1, 1e-9, 'phase 0.25: starts at the top');
  assert.ok(Math.abs(s.state('bob', 12).y - s.state('bob', 0).y) > 1, 'not a loop: 0.7 s does not divide 12 s');
  const L = set(spec, { loop: 'on' });
  close(L.state('bob', 12).y, L.state('bob', 0).y, 1e-9, 'loop: y closes');
  close(L.state('bob', 12).rot, L.state('bob', 0).rot, 1e-9, 'loop: rot closes');
  close(L.state('bob', 12 / 17 / 4).y, 840, 1e-9, 'the period snapped to 12/17 s (17 whole cycles)');
  const n = set([{ id: 'n', draw: () => {}, cycle: 3 }]);
  close(n.state('n', 2).p, 0.5, 1e-9, 'cycle: 3 — K.p runs three times');
  close(n.state('n', 12).p, 0, 1e-9, 'and closes');
  assert.equal(L.tracks[0].enter.type, 'none', "in a loop video a track that is there at 0 s enters 'none' (frame 0 = the wrap)");
});

test('a block track gets the track clock: t from `from`, dur to `to`, @start/@end its own, numbers its own', () => {
  const s = set([{ id: 'count', from: '2:0', to: '4:1.5', block: { type: 'counter', to: 100, at: '@start+0.5', dur: 4 } }]);
  const tr = s.byId.get('count');
  assert.equal(tr.from, 3);
  assert.equal(tr.life, 7.5);
  assert.deepEqual(load.plain(tr.box), load.plain(R0.ZONES.stage), 'the full fixed stage by default');
  assert.deepEqual([tr.cx, tr.cy], [540, 935]);
});

test('validation: one line per problem — where, which track, what was found, what to write', () => {
  const R = R0;
  assert.deepEqual(problems(undefined), []);
  assert.match(one('moon', /^tracks:/), /a list of tracks/);
  assert.match(one([{ object: 'sun' }], /tracks\[0\]\.id/), /every track needs an id/);
  assert.match(one([{ id: 'a', object: 'sun' }, { id: 'a', text: 'x' }], /taken/), /tracks\[1\]\.id \(track 'a'\): the id 'a' is taken by tracks\[0\]/);
  assert.match(one([{ id: 'a', objet: 'sun' }], /objet/), /tracks\[0\]\.objet \(track 'a'\): a track has no key "objet" — did you mean 'object'\?/);
  assert.match(one([{ id: 'a' }], /shows nothing/), /object: 'sun', text: 'a label', draw\(ctx, K\) or block/);
  assert.match(one([{ id: 'a', object: 'sun', text: 'x' }], /exactly one/), /`object` and `text`/);
  assert.match(one([{ id: 'a', object: 'son' }], /no object/), /did you mean 'sun'\?/);
  assert.match(one([{ id: 'a', object: 'sun', layer: 'top' }], /layer/), /'over'.*'under'.*'hud'/);
  assert.match(one([{ id: 'a', text: 'x', layer: 'hud', depth: 0.5 }], /depth/), /screen-fixed/);
  assert.match(one([{ id: 'a', object: 'sun', from: 5, to: 2 }], /before it starts/), /tracks\[0\]\.to \(track 'a'\)/);
  assert.match(one([{ id: 'a', object: 'sun', to: 30 }], /after the video's end/), /write '@end'/);
  assert.match(one([{ id: 'a', object: 'sun', from: '2:@sunn' }], /tracks\[0\]\.from/), /scene 2/);
  assert.match(one([{ id: 'a', object: 'sun', keys: { x: [[0, 1, 'ioCubc']] } }], /ease/), /tracks\[0\]\.keys\.x\[0\]\[2\] \(track 'a'\): no ease "ioCubc" — did you mean 'ioCubic'\?/);
  assert.match(one([{ id: 'a', object: 'sun', keys: { z: 3 } }], /keys\.z/), /keys: x, y, scale, rot, alpha, k/);
  assert.match(one([{ id: 'a', object: 'sun', keys: { rot: { at: 'figure', scene: 1 } } }], /keys\.rot/), /rot takes a number/);
  assert.match(one([{ id: 'a', object: 'sun', keys: { x: { at: 'figure', scene: 9 } } }], /scene/), /this video has 1–4/);
  assert.match(one([{ id: 'a', object: 'sun', path: [[0, 0], [1, 1]], keys: { x: 3 } }], /path/), /leave keys\.x and keys\.y out/);
  assert.match(one([{ id: 'a', object: 'sun', orient: true }], /orient/), /give it a path/);
  assert.match(one([{ id: 'a', object: 'sun', cycle: { y: { amp: 3 } } }], /cycle\.y/), /exactly one of period/);
  // a cycle in beats: fine with modules/beats.js in the build (it is in every build); a build without it says what to write
  assert.deepEqual(problems([{ id: 'a', object: 'sun', cycle: { y: { amp: 3, beats: 2 } } }]), []);
  const noBeats = load({ meta: META, modules: false, files: ['modules/camera.js', 'modules/tracks.js'] });
  assert.ok(
    problems([{ id: 'a', object: 'sun', cycle: { y: { amp: 3, beats: 2 } } }], {}, noBeats).some(l => /beats.*beat grid \(modules\/beats\.js\)/.test(l)),
    'a cycle in beats without modules/beats.js',
  );
  assert.match(one([{ id: 'a', object: 'sun', enter: 'zoom' }], /enter/), /'pop', 'fade', 'scale', 'none'/);
  assert.match(one([{ id: 'a', block: { type: 'countr', to: 3 } }], /block\.type/), /did you mean 'counter'\?/);
  assert.match(one([{ id: 'a', block: { type: 'counter' } }], /block/), /`to` must be a number/);
  assert.match(one([{ id: 'a', block: { type: 'figure', object: 'sunn' } }], /block\.object/), /did you mean 'sun'\?/);
  assert.match(one([{ id: 'a', object: 'sun', sfx: [{ at: 'enter', fx: 'popp' }] }], /sfx/), /no sound effect "popp" — did you mean 'pop'\?/);
  assert.match(one([{ id: 'a', object: 'sun', exit: { at: 11.9, dur: 1 } }], /exit\.at/), /ENDS by `to`/);
  // through the engine: Reel.validate asks the extension; the anchor audit does not repeat what it already said
  const v = { scenes: scenes(4), titles: ['', '', '', ''], tracks: [{ id: 'a', object: 'sun', from: '2:@sunn' }] },
    lines = R.anchors.audit(v, R.validate(v, { meta: {} }));
  assert.equal(lines.filter(l => /@sunn/.test(l)).length, 1, `one line for one bad time:\n  ${lines.join('\n  ')}`);
  assert.deepEqual(load.plain(R.validate({ scenes: scenes(4), titles: ['', '', '', ''] }, { meta: {} })), [], 'a video without tracks: nothing to say');
});

test('the catalog: every key a track takes, with the defaults compile() gives, and every layer', () => {
  const ext = R0.ext('tracks'),
    tables = load.plain(ext.catalog);
  assert.ok(Array.isArray(tables) && tables.length === 2, 'two tables for CLAUDE.md: the keys and the layers');
  for (const tb of tables) {
    assert.ok(tb.title && Array.isArray(tb.columns) && Array.isArray(tb.rows) && tb.rows.length, `a table is { title, columns, rows }: ${tb.title}`);
    for (const r of tb.rows) assert.equal(r.length, tb.columns.length, `${tb.title}: the row ${r[0]} has a cell per column`);
  }
  const [keys, layers] = tables,
    named = keys.rows.flatMap(r => r[0].split(/\s*[,·]\s*/)),
    want = ['id', 'from', 'to', 'layer', 'depth', 'object', 'text', 'draw', 'block', 'size', 'color', 'colors', 'params', 'textStyle', 'sprite', 'keys', 'path', 'along', 'orient', 'cycle', 'enter', 'exit', 'follow', 'sfx', 'pulse'];
  assert.deepEqual(named.slice().sort(), want.slice().sort(), 'the keys table names every key a track takes, once');
  for (const k of want) assert.ok(!problems([{ id: 'a', object: 'sun', [k]: undefined }]).some(l => /has no key/.test(l)), `${k} is a key compile() knows`);
  // the defaults it states are the ones compile() gives
  const row = k => keys.rows.find(r => r[0].split(/\s*[,·]\s*/).includes(k)),
    s = set([
      { id: 'o', object: 'sun', from: 1, to: 5 },
      { id: 't', text: 'words', from: 1, to: 5 },
      { id: 'f', object: 'star', follow: 'o', from: 1, to: 5 },
    ]),
    [o, t, f] = s.tracks;
  assert.equal(o.layer, 'over');
  assert.match(row('layer')[1], new RegExp(`'${o.layer}'`));
  assert.equal(row('depth')[1], String(o.depth));
  assert.match(row('size')[1], new RegExp(`^${o.size} \\(object\\) · ${t.size} \\(text\\)`));
  assert.match(row('enter')[1], new RegExp(`enter '${o.enter.type}' ${o.enter.dur} s .* exit '${o.exit.type}' ${o.exit.dur} s`));
  assert.match(row('follow')[1], new RegExp(`lag ${f.follow.lag} s`));
  assert.equal(s.tracks.every(x => x.sprite !== undefined), true);
  assert.equal(o.sprite, true, 'an object track is a sprite unless it says sprite: false');
  assert.deepEqual(layers.rows.map(r => r[0]).sort(), ['hud', 'over', 'under']);
  assert.match(layers.rows.find(r => r[0] === 'under')[2], /0 at infinity — it rolls and shakes with the camera but neither travels nor zooms/);
  assert.match(layers.example, /^tracks: \[/);
  assert.ok(!/\b(whip)\b|zoom transition/.test(JSON.stringify(tables)), 'no transition the engine does not have');
  assert.match(JSON.stringify(tables), /push, slide, match and morph/, 'the over layer names the cuts that move');
});

test('the API before boot, and what it says', () => {
  assert.throws(() => R0.tracks.state('a', 1), /has not booted/);
  assert.deepEqual(load.plain(R0.tracks.list), []);
  assert.equal(R0.tracks.moves({ type: 'dissolve' }), false);
  assert.equal(R0.tracks.moves({ type: 'dissolve', moves: true }), true, "a spec's own word wins");
  // the transitions that move are the ones that say so: push and slide (engine.js), match and morph (modules/morph.js)
  assert.equal(R0.tracks.moves({ type: 'push' }), true, 'push moves both pictures');
  assert.equal(R0.tracks.moves({ type: 'nosuch' }), false, 'a name the build does not have holds nothing');
  const R = load({ meta: META }),
    built = R.tracks.MOVES;
  assert.ok(['cut', 'wipe', 'iris', 'dissolve', 'brush', 'tear'].every(k => built[k] === false), `the masks stay masks: ${JSON.stringify(built)}`);
  assert.deepEqual(
    Object.keys(built).filter(k => built[k]).sort(),
    ['curl', 'fold', 'into', 'match', 'morph', 'panels', 'push', 'slide', 'zoom'], // modules/cuts.js: fold, curl, zoom and panels move the pictures
    'MOVES lists what this build has, and exactly the moving cuts move',
  );
  assert.deepEqual(Object.keys(built).sort(), Object.keys(R.transitions).sort());
  R.transitions.zoomer = () => {};
  R.transitions.zoomer.moves = true; // what a scene file that registers a moving transition writes
  assert.equal(R.tracks.moves({ type: 'zoomer' }), true);
  assert.equal(R.tracks.MOVES.zoomer, true, 'a transition a scene file registers is listed, read when asked');
  assert.equal(R.tracks.moves({ type: 'push', moves: false }), false, "…and a spec's own word still wins");
  const s = set([{ id: 'a', object: 'sun', keys: { x: { at: 'figure', scene: 2 } } }]);
  assert.throws(() => s.state('a', 1), /needs the player/);
  // a world track takes a mark from the scene's own layout (a camera moves both alike); a frame-fixed one from the frame
  const spaces = set([
    { id: 'w', object: 'sun', keys: { x: { at: 'figure', scene: 2 } } },
    { id: 'p', object: 'sun', depth: 0.5, path: [[0, 0], { at: 'title', scene: 3, when: '@start' }] },
    { id: 'z', object: 'sun', depth: 0, keys: { y: { at: 'figure', scene: 2 } } },
    { id: 'h', text: 'x', layer: 'hud', keys: { x: { at: 'sun', scene: 2, nth: 2 } } },
  ]);
  assert.deepEqual(load.plain(spaces.refs.map(r => [r.at, r.i, r.nth, r.when, r.frame])), [
    ['figure', 1, 1, null, false],
    ['title', 2, 1, 0, false],
    ['figure', 1, 1, null, true],
    ['sun', 1, 2, null, true],
  ]);
  assert.throws(() => s.state('b', 1), /no such track — did you mean 'a'\? — this video has 'a'/);
  assert.equal(R0.ext('tracks').order, 30);
});
