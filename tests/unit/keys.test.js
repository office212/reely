/**
 * keys.test.js — unknown keys fail the build. Every key of the video, of a scene and of `mix` is one the engine reads, one
 * an extension registers (Reel.extend({ keys: { video, scene, mix } })), one the scene file declared as its own text
 * (Reel.anchors.text) — or one problem line: a near miss gets its spelling, a name a later round will build says that it
 * is planned. The fixture is tests/keys_unknown_bad.scene.js. Run with `reely selftest keys`.
 */
'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  load = require('./_load');

const META = { scenes: 2, sceneDuration: 4 };
const two = (a = {}, b = {}, video = {}) => Object.assign({ titles: ['', ''], scenes: [Object.assign({ bg: 'day' }, a), Object.assign({ bg: 'day' }, b)] }, video);
const problems = (R, v) => load.plain(R.validate(v)).filter(p => /key '/.test(p));

test('a video written with the keys the engine and its modules read has no key problem', () => {
  const R = load({ meta: META });
  const v = two(
    { title: 'x', say: 'Hi.', block: { type: 'figure', object: 'sun' }, actor: { pose: 'idle' }, transition: { type: 'cut' }, pace: 'tight', texture: 'static', decor: false, camera: 'push-in', draw() {}, setup() {} },
    { shot: 'snow', stage: {}, lead: 0.2, tail: 0.3 },
    { sfx: [], autoSfx: false, music: { scenes: {} }, beats: undefined, mix: { music: 0.4, fx: 1, voice: 1, master: 1, duckDb: 9 }, captions: false, captionStyle: {}, layout: 'safe', camera: 'drift', tracks: [], narrationAt: 0 },
  );
  assert.deepEqual(problems(R, v), []);
  assert.deepEqual(load.plain(R.validate.keys('mix')), ['bed', 'breathe', 'duck', 'duckDb', 'fx', 'fxUnder', 'lanes', 'master', 'music', 'mute', 'spatial', 'stingers', 'voice'], 'the engine\'s bus levels and what modules/sound.js and modules/foley.js register');
  assert.ok(R.validate.keys('video').includes('sound') && R.validate.keys('scene').includes('sound'), "modules/sound.js registers 'sound' at both levels");
  assert.ok(R.validate.keys('scene').includes('camera'), "modules/camera.js registers the scene key 'camera'");
  assert.ok(R.validate.keys('video').includes('tracks'), "modules/tracks.js registers the video key 'tracks'");
});

test('planned names say so; near misses get their spelling; the rest lists what is taken and how to add a key', () => {
  const R = load({ meta: META });
  const got = problems(R, two({ thesis: 1, camra: 'push-in' }, { Title: 'x', sparkle: 1 }, { thesis: 'x', captionstyle: {}, mix: { muzic: 1, wobble: 2 } }));
  assert.equal(got[0], 'video: the key \'thesis\' — the video\'s thesis (one sentence `reely check` asks for) — is planned and not built yet: nothing would read it, so the build refuses it. Leave it out for now');
  assert.match(got[1], /^video: unknown key 'captionstyle' — did you mean 'captionStyle'\? \(a video takes: ambient, autoSfx, beats, camera, captionStyle, /);
  assert.equal(got[2], "mix: unknown key 'muzic' — did you mean 'music'? (`mix` takes: bed, breathe, duck, duckDb, fx, fxUnder, lanes, master, music, mute, spatial, stingers, voice)");
  assert.equal(got[3], '`mix` takes: bed, breathe, duck, duckDb, fx, fxUnder, lanes, master, music, mute, spatial, stingers, voice'.replace(/^/, "mix: unknown key 'wobble' — "), 'nothing near: the list, and no recipe for a mix key of your own');
  assert.match(got[4], /^scene 1: unknown key 'thesis' — /, "a planned video key is no scene key: there it is simply unknown");
  assert.match(got[5], /^scene 1: unknown key 'camra' — did you mean 'camera'\?/);
  assert.match(got[6], /^scene 2: unknown key 'Title' — did you mean 'title'\?/);
  assert.match(got[7], /^scene 2: unknown key 'sparkle' — a scene takes: actor, ambient, bg, .* — a key of your own: declare it above Reel\.video with Reel\.extend\(\{ id: 'mine', keys: \{ scene: \['sparkle'\] \} \}\), or Reel\.anchors\.text\('sparkle'\) when it holds text$/);
  assert.equal(got.length, 8);
  // every name the plan reserves is refused as planned, at its level
  for (const where of ['video', 'scene', 'mix'])
    for (const name of Object.keys(R.validate.planned[where])) {
      const v = where === 'video' ? two({}, {}, { [name]: 1 }) : where === 'mix' ? two({}, {}, { mix: { [name]: 1 } }) : two({ [name]: 1 });
      assert.match(problems(R, v)[0] || '', new RegExp(`the key '${name}' — .* is planned and not built yet`), `${where} ${name}`);
    }
});

test('a module registers its keys: they become legal — the planned ones too, once something reads them', () => {
  const R = load({ meta: META });
  const v = two({ thought: 'pixel', glow: 1 }, {}, { thesis: 'x', mix: { reverb: 0.3 } });
  assert.equal(problems(R, v).length, 4);
  R.extend({ id: 't-thesis', keys: { video: ['thesis'], scene: ['thought'] } });
  R.extend({ id: 't-mixer', keys: { mix: ['reverb'] } });
  assert.deepEqual(
    problems(R, v).map(p => p.split(' — ')[0]),
    ["scene 1: unknown key 'glow'"],
  );
  // a key of the scene file's own, declared as text: legal at both levels
  R.anchors.text('glow');
  assert.deepEqual(problems(R, v), []);
  // keys that are not a list of names are refused at registration
  assert.throws(() => R.extend({ id: 't-bad', keys: { mix: 'lanes' } }), /keys must be/);
});

test('mix must be an object', () => {
  const R = load({ meta: META });
  assert.deepEqual(load.plain(R.validate(two({}, {}, { mix: 0.5 }))).filter(p => p.startsWith('mix')), ['mix: must be an object of bus levels, e.g. mix: { music: 0.42, fx: 1.5, voice: 1, duckDb: 9 } — got 0.5']);
});

test('scenes written as functions (the oldest shape) are left to the other checks', () => {
  const R = load({ meta: META });
  assert.deepEqual(problems(R, { titles: ['', ''], scenes: [function () {}, null] }), []);
});

test('every video and fixture in the repo uses only known keys (the fixtures made of key mistakes aside)', () => {
  const fs = require('fs'),
    path = require('path'),
    root = path.resolve(__dirname, '..', '..');
  let checked = 0;
  const files = ['videos', 'tests'].flatMap(d => fs.readdirSync(path.join(root, d)).filter(f => f.endsWith('.scene.js')).map(f => path.join(d, f)));
  for (const f of files) {
    if (f.endsWith('keys_unknown_bad.scene.js') || f.endsWith('sound_bad.scene.js') || f.endsWith('foley_bad.scene.js')) continue; // fixtures made of mistakes
    const src = fs.readFileSync(path.join(root, f), 'utf8'),
      style = (/^\/\/@style\s+(\S+)/m.exec(src) || [])[1];
    let R;
    try {
      R = load({ meta: { scenes: 12, sceneDuration: 8 }, files: [f] });
    } catch (e) {
      continue; // a file that needs its style or manifest to load at all: the build's own run (reely selftest) covers it
    }
    if (!R._video) continue;
    assert.deepEqual(problems(R, R._video), [], `${f} (${style})`);
    checked++;
  }
  assert.ok(checked >= 20, `only ${checked} of ${files.length} files could be loaded here`);
});
