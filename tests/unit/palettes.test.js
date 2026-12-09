/**
 * palettes.test.js — //@palette on every hand-written 2D style, and the palettes themselves (no browser).
 *
 *   palettes     every entry of palettes.json has a paper lighter than its ink and 3–6 colours; Reel.makePalette gives
 *                each of its six moods a ground the text stands 5.5 : 1 on (the ink on a light one, white on a dark one)
 *   styles       flat, glossy, papercut, watercolor, retro and neon — the six that used to ignore //@palette — wear
 *                the palette's slots and accent and build every mood's ground from it, readable in every palette; without
 *                a palette each keeps exactly the colours it always had
 *   every style  each 2D style file reads the video's palette (K.palette or Reel.palette)
 * Pixels are `reely style contrast`'s job (tests/browser/palettes.py). Run with `reely selftest palettes`.
 */
'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('fs'),
  path = require('path'),
  load = require('./_load');

const ROOT = path.resolve(__dirname, '..', '..'),
  NAMED = JSON.parse(fs.readFileSync(path.join(ROOT, 'palettes.json'), 'utf8')),
  META = { scenes: 3, sceneDuration: 4 };
const lin = v => ((v /= 255) <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)),
  rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)),
  Y = h => {
    const [r, g, b] = rgb(h);
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  },
  cr = (a, b) => (Math.max(Y(a), Y(b)) + 0.05) / (Math.min(Y(a), Y(b)) + 0.05);
const withPal = (name, files) => load({ meta: Object.assign({}, META, name ? { palette: Object.assign({ name }, NAMED[name]) } : {}), files });
const MOODS = ['day', 'warm', 'cool', 'night', 'soft', 'vivid'];

test('palettes.json: eighteen palettes, each a paper lighter than its ink', () => {
  assert.equal(Object.keys(NAMED).length, 18);
  for (const want of ['jewel', 'editorial', 'pastel', 'duotone', 'luxe', 'mintcoral']) assert.ok(NAMED[want], `the palette ${want}`);
  for (const [name, p] of Object.entries(NAMED)) {
    assert.ok(Y(p.paper) > Y(p.ink), `${name}: paper lighter than ink`);
    assert.ok(cr(p.paper, p.ink) >= 10, `${name}: ink on paper ${cr(p.paper, p.ink).toFixed(1)} : 1`);
    assert.ok(p.colors.length >= 3 && p.colors.length <= 6 && p.about, `${name}: 3–6 colours and a line about it`);
  }
});

test('every mood of every palette is a ground the text reads on (5.5 : 1)', () => {
  for (const name of Object.keys(NAMED)) {
    const p = withPal(name).palette;
    assert.equal(p.name, name);
    for (const m of MOODS)
      for (const g of p.moods[m]) {
        const dark = Y(p.moods[m][0]) < 0.18,
          c = cr(dark ? p.white : p.ink, g);
        assert.ok(c >= 5.45, `${name} · ${m}: ${dark ? 'white' : 'ink'} on ${g} is ${c.toFixed(2)} : 1`);
      }
  }
});

test('a palette whose grounds already read is left exactly as it was', () => {
  for (const name of ['sunset', 'electric']) {
    const R = withPal(name),
      p = R.palette,
      mix = (a, b, k) => R.hex(R.mix(a, b, k));
    assert.equal(p.moods.day[0], mix(NAMED[name].paper, NAMED[name].colors[1], 0.36), `${name}: day`);
    assert.equal(p.moods.vivid[0], mix(NAMED[name].colors[2], NAMED[name].paper, 0.12), `${name}: vivid, top`);
    assert.equal(p.moods.vivid[1], mix(NAMED[name].colors[0], NAMED[name].paper, 0.3), `${name}: vivid, bottom`);
  }
});

test('luxe: every mood is a dark ground', () => {
  const p = withPal('luxe').palette;
  for (const m of MOODS) assert.ok(Y(p.moods[m][0]) < 0.05, `luxe · ${m} is dark`);
});

// the six hand-written styles that used to ignore //@palette: [file, needs the kit, the ground(s) of a mood record]
const SIX = {
  flat: m => [m.bg],
  glossy: m => m.sky.slice(1),
  papercut: m => [m.sky],
  watercolor: m => m.sky,
  retro: m => [m.bg],
  neon: m => m.sky,
};
test('flat, glossy, papercut, watercolor, retro and neon wear the palette', () => {
  for (const sid of Object.keys(SIX)) {
    const own = load.plain(withPal(null, [`styles/${sid}.js`]).styles[sid].palette);
    for (const name of Object.keys(NAMED)) {
      const R = withPal(name, [`styles/${sid}.js`]),
        st = R.styles[sid],
        pal = load.plain(st.palette),
        P = R.palette;
      assert.notDeepEqual(pal.list, own.list, `${sid} @ ${name}: the six slots are the palette's`);
      assert.notEqual(pal.accent, own.accent, `${sid} @ ${name}: the accent is the palette's`);
      for (const m of MOODS) {
        const rec = st.moods[m],
          text = sid === 'neon' ? pal.ink : rec.dark ? pal.white : pal.ink;
        for (const g of SIX[sid](rec)) assert.ok(cr(text, g) >= 4.5, `${sid} @ ${name} · ${m}: the text on ${g} is ${cr(text, g).toFixed(2)} : 1`);
        if (sid !== 'neon') assert.equal(!!rec.dark, Y(P.moods[m][0]) < 0.18, `${sid} @ ${name} · ${m}: dark when the palette's ground is`);
      }
      if (sid === 'neon') for (const c of pal.list) assert.ok(cr(c, pal.paper) >= 4.5, `neon @ ${name}: the tube ${c} glows on ${pal.paper}`);
    }
  }
});

test('without //@palette each of the six keeps its own colours', () => {
  const want = { flat: '#ff5d73', glossy: '#ff4f8b', papercut: '#e4572e', watercolor: '#d2502f', retro: '#d9482b', neon: '#ff3df0' },
    ground = { flat: m => m.bg, glossy: m => m.sky[0], papercut: m => m.sky, watercolor: m => m.sky[0], retro: m => m.bg, neon: m => m.sky[0] },
    day = { flat: '#bfe9ff', glossy: '#6fcbff', papercut: '#cfe8ef', watercolor: '#8fc6ee', retro: '#f2e6cf', neon: '#0a1030' };
  for (const sid of Object.keys(want)) {
    const st = withPal(null, [`styles/${sid}.js`]).styles[sid];
    assert.equal(st.palette.accent, want[sid], `${sid}: its accent`);
    assert.equal(ground[sid](st.moods.day), day[sid], `${sid}: its day ground`);
  }
});

test('every 2D style file reads the video palette', () => {
  const skip = new Set(['realistic.js', 'space.js']);
  for (const f of fs.readdirSync(path.join(ROOT, 'styles')).filter(f => f.endsWith('.js') && !f.startsWith('_') && !skip.has(f))) {
    const src = fs.readFileSync(path.join(ROOT, 'styles', f), 'utf8');
    assert.ok(/K\.palette\(|R\.palette\b/.test(src), `${f} honours //@palette`);
  }
});
