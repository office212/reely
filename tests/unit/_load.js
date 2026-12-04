/**
 * _load.js — the engine in a plain Node vm, for unit tests: no browser, no canvas, a few milliseconds.
 *
 *   const load = require('./_load');
 *   const Reel = load();                                          // engine + audio + director + objects + blocks (+ modules/*.js)
 *   const Reel = load({ meta: { scenes: 3, sceneDuration: 4 } }); // with a __VIDEO_META__: the format, a narration, a palette…
 *   const Reel = load({ files: ['styles/_kit.js', 'styles/noir.js', 'videos/sky.scene.js'] });   // more files, in this order
 *   const box = load.context({ meta });                           // the whole sandbox (box.Reel, box.__VIDEO_META__, …)
 *
 * The files are loaded exactly the way build.py's NODE_PROBE loads them — the same stubs for the browser globals, the
 * same order (the core list is read from build.py itself, so a new core module arrives here too), then every
 * modules/*.js if that folder exists, then the extra files — so a test sees what the build's validation sees.
 * What can be tested this way is everything that is a pure function: easing, the seeded rng, word anchors (timeOf),
 * the director's plan, block validation, the audio event list and its DSP maths. There is no canvas and no
 * AudioContext here; pixels and sound are `reely golden`'s job.
 *
 * Every call builds a fresh context, so tests cannot leak state into each other. Two things to know:
 *   · a script error throws here (the build collects them instead) — a test should fail loudly;
 *   · values made inside the vm have the vm's own Array / Object prototypes, which assert.deepStrictEqual treats as
 *     different from yours: compare with load.plain(value) (a JSON round trip) or with assert.deepEqual.
 * The file name starts with `_` and does not end in .test.js, so `node --test` never runs it as a test.
 */
'use strict';
const vm = require('vm'),
  fs = require('fs'),
  path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');

/** build.py's CORE list, in its order. */
function core() {
  try {
    const m = /^CORE\s*=\s*(\[[^\]]*\])/m.exec(fs.readFileSync(path.join(ROOT, 'build.py'), 'utf8'));
    if (m) return JSON.parse(m[1]);
  } catch (e) {
    /* fall back to the list as it was when this helper was written */
  }
  return ['engine.js', 'audio.js', 'director.js', 'objects.js', 'blocks.js'];
}

/** Every modules/*.js, sorted — the folder is optional. */
function modules() {
  const dir = path.join(ROOT, 'modules');
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter(f => f.endsWith('.js'))
    .sort()
    .map(f => path.join('modules', f));
}

/**
 * A fresh sandbox with everything loaded.
 *   opts.meta     the __VIDEO_META__ the engine sizes itself from (default {}: ten scenes of 8 s, no narration)
 *   opts.files    extra files after the core and the modules — relative to the repo root, or absolute
 *   opts.console  true lets console output through (it is silenced by default, as in the build)
 *   opts.globals  more page globals, set before any script runs: { __AUDIO__: {…} } (an embedded analysis), __PAGE_META__ …
 *   opts.modules  false loads the engine without modules/*.js — for a test of the engine's own registries (anchor heads)
 */
function context(opts = {}) {
  const noop = () => {};
  const box = {
    console: opts.console ? console : { log: noop, warn: noop, error: noop, info: noop },
    performance: { now: () => 0 },
    setTimeout: noop,
    clearTimeout: noop,
    setInterval: noop,
    clearInterval: noop,
    requestAnimationFrame: noop,
    addEventListener: noop,
    location: { search: '', hash: '' },
    navigator: { userAgent: 'node' },
  };
  box.window = box.self = box.globalThis = box;
  box.__VIDEO_META__ = opts.meta || {};
  Object.assign(box, opts.globals || {}); // more page globals build.py writes ahead of the scripts (__AUDIO__, __PAGE_META__ …)
  vm.createContext(box);
  for (const f of core().concat(opts.modules === false ? [] : modules(), opts.files || [])) {
    const file = path.isAbsolute(f) ? f : path.join(ROOT, f);
    vm.runInContext(fs.readFileSync(file, 'utf8'), box, { filename: file });
  }
  return box;
}

/** The Reel object of a fresh sandbox. */
function load(opts) {
  return context(opts).Reel;
}

module.exports = load;
module.exports.load = load;
module.exports.context = context;
module.exports.plain = x => JSON.parse(JSON.stringify(x)); // a vm value as plain data of this realm
module.exports.ROOT = ROOT;
module.exports.core = core;
