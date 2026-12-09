/**
 * music_render.js — the genre score without a browser (tools/music.py runs it: `reely music list | demo | sheet`).
 *
 *   node tools/music_render.js list                         the genres, instruments and kits as JSON
 *   node tools/music_render.js render '<json>'              { music: { genre, key, tempo, … }, seconds, seed, loop, out } →
 *                                                           a 16-bit WAV at `out`, and what was composed as JSON
 *
 * modules/instruments.js and modules/musicgenres.js are pure (no WebAudio, no canvas): the page renders the same samples.
 */
'use strict';
const fs = require('fs'),
  path = require('path');
const ROOT = path.resolve(__dirname, '..');
globalThis.Reel = { extend: d => d };
for (const f of ['arrange', 'instruments', 'musicgenres']) require(path.join(ROOT, 'modules', f + '.js'));
const R = globalThis.Reel;

function wav(b) {
  const n = b.channels[0].length,
    buf = Buffer.alloc(44 + n * 4);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + n * 4, 4);
  buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(b.sr, 24);
  buf.writeUInt32LE(b.sr * 4, 28);
  buf.writeUInt16LE(4, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++)
    for (let c = 0; c < 2; c++) buf.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(b.channels[c][i] * 32767))), 44 + i * 4 + c * 2);
  return buf;
}

const cmd = process.argv[2];
try {
  if (cmd === 'list') {
    const G = R.genres.GENRES;
    process.stdout.write(
      JSON.stringify({
        genres: Object.keys(G).map(n => ({ name: n, about: G[n].about, tempo: G[n].tempo, mode: G[n].mode, mood: G[n].mood, swing: G[n].swing, instruments: Object.assign({}, G[n].inst, G[n].arp ? {} : { arp: null }) })),
        instruments: R.instruments.list().instruments,
        kits: R.instruments.list().kits,
        sections: R.genres.SECTION_NAMES,
        scales: Object.keys(R.genres.MODES),
      }),
    );
  } else if (cmd === 'render') {
    const o = JSON.parse(process.argv[3]),
      t0 = Date.now(),
      d = R.genres.demo(Object.assign({}, o.music, { seconds: o.seconds, seed: o.seed, loop: !!o.loop })),
      t1 = Date.now();
    if (o.level != null) d.score.level = o.level;
    const b = R.instruments.render(d.score),
      t2 = Date.now();
    if (o.out) fs.writeFileSync(o.out, wav(b));
    process.stdout.write(
      JSON.stringify({
        genre: d.genre, feel: d.feel, key: d.keyName, mode: d.mode, tempo: d.tempo, bars: d.bars, duration: d.duration, energy: d.energy, loop: !!o.loop,
        instruments: d.instruments, sections: d.sections, chords: d.chords.map(c => c.name), melody: d.melody.length, kicks: d.score.kicks,
        onsets: [...new Set([].concat(...d.score.tracks.map(t => (t.notes || t.hits).filter(n => !['riser', 'revcym', 'downer'].includes(n.voice)).map(n => +n.t.toFixed(4)))))].sort((a, b2) => a - b2),
        vinyl: !!d.score.texture, swing: d.swing, lag: d.lag, scale: d.scale, tonic: d.key, stats: b.stats, composeMs: t1 - t0, renderMs: t2 - t1,
      }),
    );
  } else throw new Error('music_render.js: list | render <json>');
} catch (e) {
  process.stderr.write(String(e.message || e) + '\n');
  process.exit(1);
}
