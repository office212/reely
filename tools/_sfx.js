/**
 * _sfx.js — the designed effects library (modules/sfx.js) outside a browser, for tools/sfx.py: the engine in node (the
 * unit tests' loader), a sound made by Reel.sfx.make — the bytes the page plays.
 *
 *   node tools/_sfx.js list                      → JSON: { sounds: [{ name, family, about, dur, sync, level, tuned }], palettes, … }
 *   node tools/_sfx.js render <spec.json> <out.f32>   spec { items: [{ name, pitch, variation, key, scale, gain, pan }], gap }
 *                                                → the sounds end to end, `gap` s apart, as interleaved stereo float32
 *                                                  at 48 kHz; prints JSON { sr, frames, items: [{ name, start, dur }] }
 */
'use strict';
const fs = require('fs'),
  path = require('path'),
  load = require(path.join(__dirname, '..', 'tests', 'unit', '_load.js'));
const R = load(),
  L = R.sfx,
  SCALES = R.audio.SCALES,
  NOTE = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };
const cmd = process.argv[2];
if (cmd === 'list') {
  process.stdout.write(JSON.stringify({ sounds: L.list(), families: L.FAMILIES, designed: L.DESIGNED, palettes: L.PALETTES, material: L.MATERIAL, familyOf: L.FAMILY_OF, cuts: L.CUTS, scales: Object.keys(SCALES), variations: L.VARIATIONS }));
} else if (cmd === 'render') {
  const spec = JSON.parse(fs.readFileSync(process.argv[3], 'utf8')),
    sr = 48000,
    gap = Math.round((spec.gap == null ? 0.25 : spec.gap) * sr),
    parts = [],
    index = [];
  let n = 0;
  for (const it of spec.items) {
    const key = it.key == null ? 0 : typeof it.key === 'number' ? it.key : NOTE[it.key];
    if (key == null) throw new Error(`key ${JSON.stringify(it.key)} — use one of ${Object.keys(NOTE).join(' ')}`);
    if (it.scale != null && !SCALES[it.scale]) throw new Error(`scale ${JSON.stringify(it.scale)} — use one of ${Object.keys(SCALES).join(' ')}`);
    const b = L.make(it.name, { pitch: it.pitch, variation: it.variation, tune: { key, scale: SCALES[it.scale || 'major'] } }),
      len = b.channels[0].length,
      g = it.gain == null ? 1 : it.gain,
      a = (((it.pan || 0) + 1) * Math.PI) / 4,
      gl = it.pan ? Math.cos(a) * Math.SQRT2 * g : g,
      gr = it.pan ? Math.sin(a) * Math.SQRT2 * g : g;
    parts.push({ b, at: n, gl, gr });
    index.push({ name: it.name, start: n / sr, dur: len / sr });
    n += len + gap;
  }
  n -= gap;
  const out = new Float32Array(Math.max(1, n) * 2);
  for (const p of parts) {
    const [l, r] = p.b.channels;
    for (let i = 0; i < l.length; i++) {
      out[2 * (p.at + i)] = l[i] * p.gl;
      out[2 * (p.at + i) + 1] = r[i] * p.gr;
    }
  }
  fs.writeFileSync(process.argv[4], Buffer.from(out.buffer));
  process.stdout.write(JSON.stringify({ sr, frames: Math.max(1, n), items: index }));
} else {
  process.stderr.write('usage: node tools/_sfx.js list | render <spec.json> <out.f32>\n');
  process.exit(2);
}
