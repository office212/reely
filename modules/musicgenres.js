/*!
 * modules/musicgenres.js — music by genre, personalised in the scene file
 * ─────────────────────────────────────────────────────────────────────────────
 * `//@music genre=lofi key=D tempo=80` (or `music: { genre: 'lofi', … }` next to `scenes`) replaces the generative score
 * with a produced one: a genre is DATA — an instrument set, groove patterns, a harmonic language, a way of writing a
 * melody and a mix preset — composed here into a score (notes and hits, pure data) and rendered by
 * modules/instruments.js into one stereo buffer that plays on the music bus (ducked and carved under the voice like any
 * music). A genre implies the arrangement (`arrange=on`: sections on bar lines, the drop on the tension peak, a loop's
 * tempo fitted to whole bars, the soft effects palette); a video without `genre` composes and sounds exactly as before.
 *
 *   music: {
 *     genre: 'lofi',            // lofi pop corporate cinematic synthwave house trap acoustic funk ambient chiptune orchestral
 *     key: 'D' | 'Am', tempo: 82, scale: 'dorian',
 *     feel: 'trap',             // another genre's groove (its drum and bass patterns, swing) under this genre's sound
 *     energy: 0.6,              // 0…1: how dense and how hard it plays
 *     swing: 0.2,               // 0…0.5 of a sixteenth
 *     instruments: { lead: 'epiano', bass: '808', drums: 'lofi' | false, chords, pad, arp },
 *     progression: ['I', 'V', 'vi', 'IV'] | 'Am F C G',     // one chord a bar, played exactly as written
 *     melody: 'auto' | 7 (another melody) | 'E4 q, G4 e, A4 e, r q, C5 h' | false,   // written notes are played exactly
 *     motif: 3 | 'E4 e, G4 e, A4 q',                         // the hook that returns at the drop
 *     sections: 'auto' | [['@start', 'intro'], ['3:0', 'verse'], ['6:0', 'drop']],
 *   }
 *
 * The melody is written by rules, not dice: a two-bar hook on a rhythm of the genre, chord tones on the strong beats and
 * steps between them, a contour; bars 3–4 answer it (the same opening, another ending, home on the root); the phrase
 * repeats with a variation; the hook returns an octave up at the drop. Everything is a pure function of the video (its
 * seed, bars and keys): the same build gives the same notes, and the same samples.
 */
(function (root) {
  'use strict';
  const R = root.Reel;
  if (!R || !R.extend) return;

  const NOTE = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 },
    PC = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
  // prettier-ignore
  const MODES = {
    major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10], dorian: [0, 2, 3, 5, 7, 9, 10], lydian: [0, 2, 4, 6, 7, 9, 11],
    mixolydian: [0, 2, 4, 5, 7, 9, 10], phrygian: [0, 1, 3, 5, 7, 8, 10], harmonic: [0, 2, 3, 5, 7, 8, 11],
  };
  const SECTION_NAMES = ['intro', 'verse', 'build', 'drop', 'breakdown', 'outro'],
    ROLES = ['chords', 'pad', 'bass', 'lead', 'arp', 'drums'],
    GENRE_KEYS = ['feel', 'energy', 'instruments', 'progression', 'melody', 'motif', 'swing', 'sections'],
    KNOWN = ['genre', 'key', 'tempo', 'scale', 'mood', 'scenes', 'stingers', 'form', 'arrange'].concat(GENRE_KEYS),
    ALIAS = { 'orchestral-lite': 'orchestral', 'lo-fi': 'lofi', lofihiphop: 'lofi', edm: 'house', '8bit': 'chiptune', chip: 'chiptune', epic: 'cinematic', retrowave: 'synthwave', folk: 'acoustic' };
  const quote = v => (typeof v === 'string' ? `'${v}'` : JSON.stringify(v)),
    num = v => typeof v === 'number' && isFinite(v),
    isObj = v => v && typeof v === 'object' && !Array.isArray(v),
    clamp = (v, a, b) => Math.max(a, Math.min(b, v)),
    lerp = (a, b, k) => a + (b - a) * k,
    r6 = v => +v.toFixed(6);

  /**
   * The rhythms a hook is written on: two bars of sixteenths — x a note, - holds it, . rest. Each ends on a long note or a
   * rest: a phrase breathes.
   */
  // prettier-ignore
  const RHY = {
    pop:  ['x-x-x---x-x-x---x-x-x-x-x-------', 'x---x-x-..x-x---x---x-x-x-------', '..x-x-x-x---x---..x-x-x-x-------', 'x-x---x-x-x-....x-x---x-x-------'],
    sync: ['x--x--x-..x-x-..x--x--x-x-------', '..x-x--x--x-....x-x--x--x-------', 'x-.x-x-.x--x--..x-.x-x-.x-------', 'x--x-x--x-x-....x--x-x--x---....'],
    slow: ['x-------x---x---x---------------', 'x-----------x---x-------x-------', 'x---x---x-------x---------------', '....x---x---x---x---------------'],
    lilt: ['x--x-.x-....x---x--x-.x---------', '..x--x--x---....x-x--x--x-------', 'x---..x-x--x----x---..x-x-------', 'x-x--x--....x-x-x--x------......'],
    trap: ['x-x-x-..x-..x-x-x-x-x-..x-------', 'x--x--x-....x-x-x--x--x-x-----..', 'x-x-..x-x-..x---x-x-..x-x-------', 'x---x-x-..x-x-..x---x-x-x-------'],
    chip: ['x-x-x-x-xxx-x-..x-x-x-x-x---x---', 'x-xxx-x-x-x-x---x-xxx-x-x-------', 'xxx-x-x-x---x-x-xxx-x-x-x-------', 'x-x-xx-xx-x-x---x-x-xx-xx-------'],
  };

  /**
   * The genres. Patterns are 16 steps a bar per density (light: verse, intro, outro · full: the drop · build · brk: the
   * breakdown). Drums: x a hit, X an accent, g a ghost, r two hits in the step (a 32nd roll), t three. Bass: R root, 3 third,
   * 5 fifth, 7 seventh, O octave, a an approach note into the next bar's root, - holds, . rest. Comp (the chord
   * instrument): x the chord, s a soft one, 0–3 one chord tone (a broken chord), - holds, . rest.
   */
  // prettier-ignore
  const GENRES = {
    lofi: {
      about: 'lo-fi hip hop: jazzy seventh chords on an electric piano, an upright bass, a dusty swung kit, felt-piano phrases, vinyl and tape',
      mood: 'calm', tempo: 80, mode: 'major', swing: 0.2, lag: 0.014, human: 0.008, home: 'Imaj9', dom: 'V7',
      inst: { chords: 'epiano', pad: null, bass: 'upright', lead: 'felt', arp: null, drums: 'lofi' },
      prog: { verse: ['ii9', 'V7', 'Imaj7', 'vi7'], drop: ['IVmaj7', 'iii7', 'ii9', 'V7'] },
      comp: { light: 'x-----..s-----..', full: 'x--s----x-.s--..', build: 'x---s---x---s---', brk: 'x---------------' }, roll: 0.012, hold: 0.95,
      kick: { light: 'x.........x.....', full: 'x......x..x.....', build: 'x.........x.....', brk: '' },
      snr:  { light: '....x.......x...', full: '....x..g....x...', build: '....x.......x...', brk: '' }, backbeat: 'snare',
      hat:  { light: 'x.x.x.x.x.x.x.x.', full: 'x.x.x.xxx.x.x.x.', build: 'x.x.x.x.x.x.x.x.', brk: '' },
      ohat: { light: '', full: '', build: '', brk: '' }, perc: { light: '', full: '..........x.....', build: '', brk: '....x.......x...' },
      shk:  { light: '', full: 'x.x.x.x.x.x.x.x.', build: '', brk: '' }, fill: 'none',
      bass: { light: 'R-----..5-R-....', full: 'R--R--..5-R-..a.', build: 'R-----..R-----..', brk: 'R---------------' },
      lead: { rhy: 'lilt', range: [62, 81], legato: 0.9, sparse: true },
      mix: { chords: { gain: 0.8, chorus: { mix: 0.45, rate: 0.5 }, rev: 0.25, eq: [['lowpass', 3800, 0.7, 0]] }, bass: { gain: 0.95 }, lead: { gain: 0.7, rev: 0.4, dly: 0.25 }, drums: { gain: 0.95, rev: 0.06, eq: [['lowpass', 9500, 0.7, 0]] },
             reverb: { decay: 1.4, wet: 0.9, damp: 0.5 }, delay: { div: 0.75, fb: 0.3, wet: 0.6, damp: 2200 }, pump: 0.18, master: { lp: 7800, low: 1.5, high: -1.5, wow: 1, drive: 1.4 }, vinyl: 0.55 },
    },
    pop: {
      about: 'modern pop: piano chords and a string pad, a plucked synth bass, a clean punchy kit with claps, a singing synth lead, a little pump',
      mood: 'upbeat', tempo: 112, mode: 'major', swing: 0, lag: 0, human: 0.004, home: 'I', dom: 'V',
      inst: { chords: 'piano', pad: 'strings', bass: 'synthbass', lead: 'lead', arp: 'pluck', drums: 'pop' },
      prog: { verse: ['I', 'V', 'vi', 'IV'], drop: ['vi', 'IV', 'I', 'V'] },
      comp: { light: 'x---x---x---x-x-', full: 'x-.x-.x-x-.x-.x-', build: 'x-x-x-x-x-x-x-x-', brk: 'x-------x-------' }, roll: 0.004, hold: 0.9,
      kick: { light: 'x.....x...x.....', full: 'x...x...x...x...', build: 'x...x...x...x...', brk: '' },
      snr:  { light: '....x.......x...', full: '....x.......x...', build: '....x.......x...', brk: '' }, backbeat: 'clap', layer: 'snare',
      hat:  { light: 'x.x.x.x.x.x.x.x.', full: 'x.x.x.x.x.x.x.xx', build: 'xxxxxxxxxxxxxxxx', brk: '' },
      ohat: { light: '', full: '..x...x...x...x.', build: '', brk: '' }, perc: { light: '', full: 'x.x.x.x.x.x.x.x.', build: '', brk: 'x...x...x...x...' },
      shk:  { light: '', full: '', build: '', brk: '' }, fill: 'snare', impact: true,
      bass: { light: 'R---..R-R---..5-', full: 'R.R.O.R.R.R.O.5.', build: 'R.R.R.R.R.R.R.R.', brk: 'R-------5-------' },
      arp: { rate: 4, pattern: 'updown', oct: 12, len: 0.7, in: ['build', 'drop'] },
      lead: { rhy: 'pop', range: [67, 86], legato: 0.85, double: true },
      mix: { chords: { gain: 0.75, rev: 0.2, side: 0.25 }, pad: { gain: 0.45, rev: 0.4, side: 0.4 }, bass: { gain: 0.9, side: 0.35 }, lead: { gain: 0.72, rev: 0.3, dly: 0.35 }, arp: { gain: 0.4, dly: 0.4, rev: 0.2, pan: 0.25 }, drums: { gain: 1, rev: 0.08 },
             reverb: { decay: 1.7, wet: 0.85, damp: 0.35 }, delay: { div: 0.75, fb: 0.32, wet: 0.6 }, pump: 0.35, master: { low: 1, high: 1.5, drive: 1.2 } },
    },
    corporate: {
      about: 'uplifting corporate: a muted-guitar pulse, piano and strings, a finger bass, a mallet hook, a light kit with claps and a shaker',
      mood: 'upbeat', tempo: 116, mode: 'major', swing: 0, lag: 0, human: 0.004, home: 'Iadd9', dom: 'Vsus4',
      inst: { chords: 'mute', pad: 'strings', bass: 'finger', lead: 'mallet', arp: 'piano', drums: 'pop' },
      prog: { verse: ['Iadd9', 'V', 'vi7', 'IVadd9'], drop: ['IVadd9', 'I', 'V', 'vi7'] },
      comp: { light: '0.1.2.1.0.1.2.1.', full: '0.1.2.1.0.1.2.3.', build: '0.1.2.1.0.1.2.1.', brk: '0...2...1...2...' }, roll: 0, hold: 0.8,
      kick: { light: 'x.......x.......', full: 'x.....x.x.......', build: 'x...x...x...x...', brk: '' },
      snr:  { light: '....x.......x...', full: '....x.......x...', build: '....x.......x...', brk: '' }, backbeat: 'clap',
      hat:  { light: '', full: 'x.x.x.x.x.x.x.x.', build: 'x.x.x.x.x.x.x.x.', brk: '' },
      ohat: { light: '', full: '', build: '', brk: '' }, perc: { light: '', full: '..x...x...x...x.', build: '', brk: '' },
      shk:  { light: 'x.x.x.x.x.x.x.x.', full: 'xxxxxxxxxxxxxxxx', build: 'xxxxxxxxxxxxxxxx', brk: 'x.x.x.x.x.x.x.x.' }, fill: 'snare',
      bass: { light: 'R-------R---..5-', full: 'R---R-..R---5-R-', build: 'R.R.R.R.R.R.R.R.', brk: 'R---------------' },
      arp: { rate: 1, pattern: 'block', oct: 0, len: 3.6, in: ['verse', 'build', 'drop', 'breakdown', 'outro', 'intro'] },
      lead: { rhy: 'pop', range: [69, 88], legato: 0.8, sparse: true },
      mix: { chords: { gain: 0.6, pan: -0.3, dly: 0.3, rev: 0.15 }, pad: { gain: 0.5, rev: 0.45 }, bass: { gain: 0.9 }, lead: { gain: 0.6, rev: 0.35, dly: 0.3, pan: 0.15 }, arp: { gain: 0.6, rev: 0.3, pan: 0.2 }, drums: { gain: 0.85, rev: 0.1 },
             reverb: { decay: 1.9, wet: 0.9, damp: 0.3 }, delay: { div: 0.75, fb: 0.3, wet: 0.55 }, pump: 0.12, master: { low: 0.5, high: 2 } },
    },
    cinematic: {
      about: 'cinematic: a string ensemble and brass over a deep sub, a broken piano figure, taikos and a low boom, a slow theme, a long hall',
      mood: 'tense', tempo: 92, mode: 'minor', swing: 0, lag: 0, human: 0.006, home: 'i', dom: 'V',
      inst: { chords: 'piano', pad: 'strings', bass: 'sub', lead: 'brass', arp: null, drums: 'cinematic' },
      prog: { verse: ['i', 'VI', 'III', 'VII'], drop: ['i', 'VI', 'iv', 'V'] },
      comp: { light: '0.2.1.2.0.2.1.2.', full: '0.2.1.2.3.2.1.2.', build: '0.2.1.2.0.2.1.2.', brk: '0...1...2...1...' }, roll: 0, hold: 1.6,
      kick: { light: 'x...............', full: 'x.....x...x.....', build: 'x.......x.......', brk: '' },
      snr:  { light: '', full: '........x.......', build: '', brk: '' }, backbeat: 'clap',
      hat:  { light: '', full: 'x.x.x.x.x.x.x.x.', build: 'x.x.x.x.x.x.x.x.', brk: '' },
      ohat: { light: '', full: '', build: '', brk: '' }, perc: { light: '..........x.x...', full: '...x..x....x.xx.', build: 'x..x..x.x..x..x.', brk: '' },
      shk:  { light: '', full: '', build: '', brk: '' }, fill: 'tom', impact: true,
      bass: { light: 'R---------------', full: 'R-----R-R-------', build: 'R-------R-------', brk: 'R---------------' },
      lead: { rhy: 'slow', range: [55, 76], legato: 1 },
      mix: { chords: { gain: 0.6, rev: 0.45, pan: -0.15 }, pad: { gain: 0.75, rev: 0.55 }, bass: { gain: 0.85 }, lead: { gain: 0.6, rev: 0.5 }, drums: { gain: 1.05, rev: 0.28 },
             reverb: { decay: 3, wet: 1, damp: 0.3, pre: 0.025 }, delay: { div: 1, fb: 0.2, wet: 0.3 }, pump: 0, master: { low: 2, high: 0.5, drive: 1.1, comp: { thresh: -13 } } },
    },
    synthwave: {
      about: 'synthwave: a chorused analog poly, a supersaw in the drop, a driving eighth-note bass, a sixteenth arpeggio, gated snares, a lead with a dotted delay',
      mood: 'tech', tempo: 104, mode: 'minor', swing: 0, lag: 0, human: 0.002, home: 'i', dom: 'VII',
      inst: { chords: 'poly', pad: 'supersaw', bass: 'synthbass', lead: 'lead', arp: 'pluck', drums: 'synthwave' },
      prog: { verse: ['i', 'VI', 'III', 'VII'], drop: ['VI', 'VII', 'i', 'i'] },
      comp: { light: 'x---------------', full: 'x-------x-------', build: 'x---------------', brk: 'x---------------' }, roll: 0.006, hold: 1,
      kick: { light: 'x.......x.......', full: 'x...x...x...x...', build: 'x...x...x...x...', brk: '' },
      snr:  { light: '....x.......x...', full: '....x.......x...', build: '....x.......x...', brk: '' }, backbeat: 'snare',
      hat:  { light: 'x.x.x.x.x.x.x.x.', full: 'x.xxx.xxx.xxx.xx', build: 'xxxxxxxxxxxxxxxx', brk: '' },
      ohat: { light: '', full: '..x...x...x...x.', build: '', brk: '' }, perc: { light: '', full: '', build: '', brk: '' },
      shk:  { light: '', full: '', build: '', brk: '' }, fill: 'tom', impact: true,
      bass: { light: 'R.R.R.R.R.R.R.R.', full: 'R.R.R.R.R.R.O.R.', build: 'R.R.R.R.R.R.R.R.', brk: 'R---------------' },
      arp: { rate: 4, pattern: 'up', oct: 12, len: 0.6, in: ['verse', 'build', 'drop', 'breakdown'] },
      lead: { rhy: 'pop', range: [65, 86], legato: 0.95, double: true },
      mix: { chords: { gain: 0.6, chorus: { mix: 0.6, rate: 0.7 }, rev: 0.35, side: 0.3 }, pad: { gain: 0.42, rev: 0.4, side: 0.45, in: ['drop', 'build'] }, bass: { gain: 0.9, side: 0.3 }, lead: { gain: 0.66, rev: 0.35, dly: 0.5 }, arp: { gain: 0.38, dly: 0.45, rev: 0.2, pan: -0.2 }, drums: { gain: 1, rev: 0.16 },
             reverb: { decay: 2.3, wet: 0.95, damp: 0.25 }, delay: { div: 0.75, fb: 0.42, wet: 0.7 }, pump: 0.3, master: { low: 1, high: 1.5, drive: 1.2, width: 1.15 } },
    },
    house: {
      about: 'house: four on the floor with offbeat hats and claps, organ-like chord stabs, an offbeat bass, a pumping pad, a vibraphone hook',
      mood: 'upbeat', tempo: 124, mode: 'minor', swing: 0.06, lag: 0, human: 0.002, home: 'i7', dom: 'VII',
      inst: { chords: 'stab', pad: 'pad', bass: 'synthbass', lead: 'vibes', arp: null, drums: 'house' },
      prog: { verse: ['i7', 'i7', 'VImaj7', 'VII'], drop: ['i7', 'III', 'VImaj7', 'VII'] },
      comp: { light: '..x..x....x..x..', full: '..x..x..x.x..x.x', build: '..x...x...x...x.', brk: 'x---------------' }, roll: 0, hold: 0.55,
      kick: { light: 'x...x...x...x...', full: 'x...x...x...x...', build: 'x...x...x...x...', brk: '' },
      snr:  { light: '', full: '....x.......x...', build: '....x.......x...', brk: '' }, backbeat: 'clap',
      hat:  { light: '', full: 'x.xxx.xxx.xxx.xx', build: 'xxxxxxxxxxxxxxxx', brk: '' },
      ohat: { light: '..x...x...x...x.', full: '..x...x...x...x.', build: '..x...x...x...x.', brk: '' }, perc: { light: '', full: '...x......x..x..', build: '', brk: '...x......x.....' },
      shk:  { light: '', full: 'xxxxxxxxxxxxxxxx', build: '', brk: 'x.x.x.x.x.x.x.x.' }, fill: 'snare', impact: true,
      bass: { light: '..R...R...R...R.', full: '..R.R.R.O.R.R.5.', build: 'R.R.R.R.R.R.R.R.', brk: 'R-------5-------' },
      lead: { rhy: 'sync', range: [65, 84], legato: 0.8, sparse: true },
      mix: { chords: { gain: 0.6, rev: 0.3, dly: 0.35, side: 0.5 }, pad: { gain: 0.5, rev: 0.4, side: 0.75 }, bass: { gain: 0.95, side: 0.6 }, lead: { gain: 0.6, rev: 0.4, dly: 0.4 }, drums: { gain: 1.05, rev: 0.07 },
             reverb: { decay: 1.8, wet: 0.85, damp: 0.3 }, delay: { div: 0.75, fb: 0.35, wet: 0.6 }, pump: 0.7, master: { low: 1.5, high: 1.5, drive: 1.3 } },
    },
    trap: {
      about: 'trap: an 808 that glides under a half-time clap, ticking hats that roll, a dark felt piano and a bell melody',
      mood: 'tense', tempo: 140, mode: 'minor', swing: 0, lag: 0.006, human: 0.002, home: 'i', dom: 'v',
      inst: { chords: 'felt', pad: 'pad', bass: '808', lead: 'bell', arp: null, drums: 'trap' },
      prog: { verse: ['i', 'i', 'VI', 'v'], drop: ['i', 'VI', 'iv', 'v'] },
      comp: { light: 'x-----..s-------', full: 'x-----s-..x-----', build: 'x-------x-------', brk: 'x---------------' }, roll: 0.01, hold: 1,
      kick: { light: 'x.....x...x.....', full: 'x..x..x...x..x..', build: 'x.......x.......', brk: '' },
      snr:  { light: '........x.......', full: '........x.......', build: '........x.......', brk: '' }, backbeat: 'clap', layer: 'snare',
      hat:  { light: 'x.x.x.x.x.x.x.x.', full: 'x.x.x.r.x.x.x.t.', build: 'x.x.x.x.r.r.t.t.', brk: '' }, hatRolls: true,
      ohat: { light: '', full: '..............x.', build: '', brk: '' }, perc: { light: '', full: '...x......x.....', build: '', brk: '....x.......x...' },
      shk:  { light: '', full: '', build: '', brk: '' }, fill: 'hat', impact: true,
      bass: { light: 'R---------R-----', full: 'R-----R---O--.R-', build: 'R---------------', brk: 'R---------------' },
      lead: { rhy: 'trap', range: [67, 86], legato: 0.7 },
      mix: { chords: { gain: 0.55, rev: 0.4 }, pad: { gain: 0.35, rev: 0.4, in: ['drop', 'breakdown', 'build'] }, bass: { gain: 0.88 }, lead: { gain: 0.6, rev: 0.4, dly: 0.35 }, drums: { gain: 1, rev: 0.06 },
             reverb: { decay: 2, wet: 0.85, damp: 0.4 }, delay: { div: 0.75, fb: 0.3, wet: 0.5 }, pump: 0.25, master: { low: 2.5, high: 1, drive: 1.5 } },
    },
    acoustic: {
      about: 'acoustic: a strummed nylon guitar, an upright bass, brushes, a shaker and a tambourine, a whistled tune in a small room',
      mood: 'playful', tempo: 98, mode: 'major', swing: 0.1, lag: 0, human: 0.008, home: 'I', dom: 'V',
      inst: { chords: 'guitar', pad: null, bass: 'upright', lead: 'whistle', arp: 'steel', drums: 'acoustic' },
      prog: { verse: ['I', 'IV', 'vi', 'V'], drop: ['IV', 'I', 'V', 'vi'] },
      comp: { light: 'x---x-s---s-x-s-', full: 'x---x-s-..s-x-s-', build: 'x-x-x-x-x-x-x-x-', brk: 'x-------x-------' }, roll: 0.014, hold: 1.1,
      kick: { light: 'x.......x.......', full: 'x.....x.x.......', build: 'x...x...x...x...', brk: '' },
      snr:  { light: '....x.......x...', full: '....x.......x...', build: '....x.......x...', brk: '' }, backbeat: 'snare',
      hat:  { light: 'x.x.x.x.x.x.x.x.', full: 'x.xxx.xxx.xxx.xx', build: 'x.x.x.x.x.x.x.x.', brk: 'x.x.x.x.x.x.x.x.' },
      ohat: { light: '', full: '....x.......x...', build: '', brk: '' }, perc: { light: '', full: '', build: '', brk: '' },
      shk:  { light: '', full: '', build: '', brk: '' }, fill: 'tom',
      bass: { light: 'R-------5-------', full: 'R-----R-5-----a.', build: 'R---R---R---R---', brk: 'R---------------' },
      arp: { rate: 2, pattern: 'travis', oct: 0, len: 2, in: ['drop', 'breakdown', 'intro'] },
      lead: { rhy: 'pop', range: [72, 91], legato: 0.9, sparse: true },
      mix: { chords: { gain: 0.85, rev: 0.22, pan: -0.2 }, bass: { gain: 0.95 }, lead: { gain: 0.5, rev: 0.4 }, arp: { gain: 0.6, rev: 0.25, pan: 0.35 }, drums: { gain: 0.8, rev: 0.18 },
             reverb: { decay: 1.1, wet: 0.9, damp: 0.45, pre: 0.008 }, delay: { div: 0.5, fb: 0.15, wet: 0.2 }, pump: 0, master: { low: 0.5, high: 1 } },
    },
    funk: {
      about: 'funk: sixteenth-note muted guitar, electric-piano stabs, a syncopated finger bass with octave pops, brass hits, a tight kit with ghost notes',
      mood: 'playful', tempo: 104, mode: 'dorian', swing: 0.12, lag: 0, human: 0.005, home: 'i7', dom: 'IV7',
      inst: { chords: 'mute', pad: 'brass', bass: 'finger', lead: 'epiano', arp: null, drums: 'funk' },
      prog: { verse: ['i7', 'i7', 'IV7', 'i7'], drop: ['i7', 'IV7', 'v7', 'IV7'] },
      comp: { light: '..x.s.x...x.s.xs', full: 'x.xsx.sx.sx.xsxs', build: 'x.x.x.x.x.x.x.x.', brk: '..x.......x.....' }, roll: 0.008, hold: 0.5,
      kick: { light: 'x.....x...x.....', full: 'x..x..x...x..x..', build: 'x...x...x...x...', brk: '' },
      snr:  { light: '....x..g.g..x...', full: '....x..g.g..x..g', build: '....x.......x...', brk: '' }, backbeat: 'snare',
      hat:  { light: 'x.x.x.x.x.x.x.x.', full: 'xxXxxxXxxxXxxxXx', build: 'xxxxxxxxxxxxxxxx', brk: '' },
      ohat: { light: '', full: '..............x.', build: '', brk: '' }, perc: { light: '', full: '..x..x....x..x..', build: '', brk: '..x..x....x..x..' },
      shk:  { light: '', full: '', build: '', brk: '' }, fill: 'snare',
      bass: { light: 'R..R..O.....R.5.', full: 'R..R.O.R..7.R.Oa', build: 'R.R.R.R.R.R.R.R.', brk: 'R-----....R-....' },
      stabs: { full: 'x.....x.........', light: '', build: '', brk: '' },
      lead: { rhy: 'sync', range: [65, 84], legato: 0.75, sparse: true },
      mix: { chords: { gain: 0.6, pan: -0.35, rev: 0.12 }, pad: { gain: 0.5, rev: 0.25, pan: 0.2 }, bass: { gain: 1 }, lead: { gain: 0.7, rev: 0.25, chorus: { mix: 0.35 }, pan: 0.2 }, drums: { gain: 0.95, rev: 0.08 },
             reverb: { decay: 1, wet: 0.8, damp: 0.4, pre: 0.006 }, delay: { div: 0.5, fb: 0.2, wet: 0.3 }, pump: 0.1, master: { low: 1, high: 1.5, drive: 1.2 } },
    },
    ambient: {
      about: 'ambient: slow pads that open over two bars a chord, a harp, far vibraphone notes, a sub, almost no drums, a very long hall',
      mood: 'dreamy', tempo: 72, mode: 'lydian', swing: 0, lag: 0, human: 0.01, home: 'Imaj9', dom: 'Vsus4', chordRate: 2,
      inst: { chords: 'pad', pad: 'strings', bass: 'sub', lead: 'vibes', arp: 'harp', drums: 'ambient' },
      prog: { verse: ['Imaj9', 'IVmaj7', 'vi9', 'IVmaj7'], drop: ['IVmaj7', 'Imaj9', 'Vsus4', 'vi9'] },
      comp: { light: 'x---------------', full: 'x---------------', build: 'x---------------', brk: 'x---------------' }, roll: 0.03, hold: 1.05,
      kick: { light: '', full: 'x.........x.....', build: '', brk: '' },
      snr:  { light: '', full: '........x.......', build: '', brk: '' }, backbeat: 'snare',
      hat:  { light: '', full: '', build: '', brk: '' }, ohat: { light: '', full: '', build: '', brk: '' },
      perc: { light: '', full: '', build: '', brk: '' }, shk: { light: '', full: 'x...x...x...x...', build: 'x...x...x...x...', brk: '' }, fill: 'none',
      bass: { light: 'R---------------', full: 'R-------5-------', build: 'R---------------', brk: 'R---------------' },
      arp: { rate: 2, pattern: 'updown', oct: 12, len: 3, in: ['verse', 'build', 'drop', 'outro'] },
      lead: { rhy: 'slow', range: [69, 88], legato: 1, sparse: true },
      mix: { chords: { gain: 0.7, rev: 0.6, chorus: { mix: 0.5, rate: 0.25 } }, pad: { gain: 0.5, rev: 0.6 }, bass: { gain: 0.7 }, lead: { gain: 0.5, rev: 0.7, dly: 0.5 }, arp: { gain: 0.42, rev: 0.6, dly: 0.4, pan: -0.25 }, drums: { gain: 0.6, rev: 0.4 },
             reverb: { decay: 4.2, wet: 1.1, damp: 0.3, pre: 0.03 }, delay: { div: 1.5, fb: 0.45, wet: 0.7, damp: 1800 }, pump: 0, master: { low: 1, high: -1, lp: 11000, width: 1.2, comp: { thresh: -12, ratio: 1.6 } } },
    },
    chiptune: {
      about: 'chiptune: pulse-wave arpeggios for chords, a square lead, a triangle bass that bounces in octaves, a noise-channel kit, dry',
      mood: 'playful', tempo: 140, mode: 'major', swing: 0, lag: 0, human: 0, home: 'I', dom: 'V',
      inst: { chords: null, pad: null, bass: 'chipbass', lead: 'square', arp: 'pulse', drums: 'chiptune' },
      prog: { verse: ['I', 'IV', 'V', 'I'], drop: ['vi', 'IV', 'I', 'V'] },
      comp: { light: '', full: '', build: '', brk: '' }, roll: 0, hold: 0.5,
      kick: { light: 'x.......x.......', full: 'x...x...x...x...', build: 'x...x...x...x...', brk: '' },
      snr:  { light: '....x.......x...', full: '....x.......x...', build: '....x.......x...', brk: '' }, backbeat: 'snare',
      hat:  { light: 'x.x.x.x.x.x.x.x.', full: 'x.xxx.xxx.xxx.xx', build: 'xxxxxxxxxxxxxxxx', brk: 'x.x.x.x.x.x.x.x.' },
      ohat: { light: '', full: '', build: '', brk: '' }, perc: { light: '', full: '', build: '', brk: '' },
      shk:  { light: '', full: '', build: '', brk: '' }, fill: 'tom',
      bass: { light: 'R.O.R.O.R.O.R.O.', full: 'R.O.R.O.5.O.R.O.', build: 'R.R.R.R.R.R.R.R.', brk: 'R-------5-------' },
      arp: { rate: 4, pattern: 'up', oct: 0, len: 0.9, in: ['intro', 'verse', 'build', 'drop', 'breakdown', 'outro'] },
      lead: { rhy: 'chip', range: [69, 91], legato: 0.8, double: true },
      mix: { bass: { gain: 0.8 }, lead: { gain: 0.6, dly: 0.25 }, arp: { gain: 0.42, pan: -0.2, dly: 0.15 }, drums: { gain: 0.85 },
             reverb: { decay: 0.5, wet: 0 }, delay: { div: 0.75, fb: 0.25, wet: 0.45, damp: 6000 }, pump: 0, master: { low: 0, high: 0, comp: { thresh: -12 } } },
    },
    orchestral: {
      about: 'orchestral-lite: strings and brass, a harp, pizzicato bass, glockenspiel, timpani and a field snare in a concert hall',
      mood: 'wonder', tempo: 96, mode: 'major', swing: 0, lag: 0, human: 0.007, home: 'I', dom: 'V',
      inst: { chords: 'harp', pad: 'strings', bass: 'upright', lead: 'bell', arp: null, drums: 'orchestral' },
      prog: { verse: ['I', 'vi', 'IV', 'V'], drop: ['IV', 'V', 'iii', 'vi'] },
      comp: { light: '0.1.2.3.2.1.2.1.', full: '0123210123212321', build: '0.1.2.3.0.1.2.3.', brk: '0...1...2...3...' }, roll: 0, hold: 1.5,
      kick: { light: '', full: 'x.......x.......', build: 'x...............', brk: '' },
      snr:  { light: '', full: 'x..xx.x.x..xx.xx', build: 'x.x.x.x.x.x.x.x.', brk: '' }, backbeat: 'snare', snrLevel: 0.45,
      hat:  { light: '', full: '....x.......x...', build: '', brk: '' }, ohat: { light: '', full: '', build: '', brk: '' },
      perc: { light: '', full: '', build: '', brk: '' }, shk: { light: '', full: '', build: '', brk: '' }, fill: 'tom', toms: { light: 'x...............', full: 'x.........x.x...', build: 'x.......x.......', brk: '' }, impact: true,
      bass: { light: 'R.......5.......', full: 'R...R...5...R...', build: 'R...R...R...R...', brk: 'R---------------' },
      brass: { full: 'x-------x-----x-', build: 'x---------------', light: '', brk: '' },
      lead: { rhy: 'pop', range: [72, 93], legato: 1, sparse: true },
      mix: { chords: { gain: 0.6, rev: 0.4, pan: -0.25 }, pad: { gain: 0.75, rev: 0.5 }, bass: { gain: 0.8, rev: 0.2 }, lead: { gain: 0.5, rev: 0.5, pan: 0.2 }, drums: { gain: 0.9, rev: 0.35 },
             reverb: { decay: 2.8, wet: 1, damp: 0.28, pre: 0.02 }, delay: { div: 1, fb: 0.1, wet: 0 }, pump: 0, master: { low: 1, high: 1, comp: { thresh: -13, ratio: 1.8 } } },
    },
  };
  /** What each section plays: its pattern density and a level 0…1 per part (0: out); `vel` how hard. */
  // prettier-ignore
  const SECTIONS = {
    intro:     { about: 'the chords alone, a hint of the hook, a shaker; no kick, no bass', dens: 'light', chords: 0.8, pad: 0.8, bass: 0, lead: 'hint', arp: 0.5, kick: 0, snr: 0, hat: 0, ohat: 0, perc: 0.5, shk: 0.7, vel: 0.7 },
    verse:     { about: 'the groove at rest: kick, backbeat, bass, the hook stated and answered', dens: 'light', chords: 0.9, pad: 0.7, bass: 0.9, lead: 1, arp: 0.6, kick: 0.85, snr: 0.8, hat: 0.8, ohat: 0.7, perc: 0.7, shk: 0.7, vel: 0.84 },
    build:     { about: 'the parts double up and climb: a roll, a riser and a reversed cymbal over the last bar', dens: 'build', chords: 1, pad: 0.9, bass: 0.9, lead: 0, arp: 0.8, kick: 0.9, snr: 0.7, hat: 0.9, ohat: 0, perc: 0.8, shk: 0.9, vel: [0.8, 1] },
    drop:      { about: 'everything: an impact and a crash on its first beat, the full groove, the hook an octave up, doubled', dens: 'full', chords: 1, pad: 1, bass: 1, lead: 1.1, arp: 1, kick: 1, snr: 1, hat: 1, ohat: 1, perc: 1, shk: 1, vel: 1 },
    breakdown: { about: 'the drums fall away: pad, chords and the hook far off, then it opens again', dens: 'brk', chords: 0.8, pad: 1, bass: 0.6, lead: 0.7, arp: 0.45, kick: 0, snr: 0, hat: 0.4, ohat: 0, perc: 0.6, shk: 0.6, vel: 0.7 },
    outro:     { about: 'the groove thins, the hook once more, and the last bar resolves home and rings', dens: 'light', chords: 0.85, pad: 0.8, bass: 0.75, lead: 0.8, arp: 0.5, kick: 0.6, snr: 0.45, hat: 0.5, ohat: 0, perc: 0.5, shk: 0.5, vel: 0.76 },
  };
  const TURNAROUND = Object.assign({}, SECTIONS.verse, { about: "a loop's last section: the verse's density, a fill back into bar one" });

  function lev(a, b) {
    const m = a.length,
      n = b.length,
      d = Array.from({ length: m + 1 }, (_, i) => [i].concat(new Array(n).fill(0)));
    for (let j = 1; j <= n; j++) d[0][j] = j;
    for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[m][n];
  }
  const mean = (k, names) => {
    const low = String(k).toLowerCase(),
      hit = names.map(n => [n, lev(low, n.toLowerCase())]).filter(x => x[1] <= Math.max(2, Math.floor(x[0].length / 3))).sort((a, b) => a[1] - b[1])[0];
    return hit ? ` — did you mean '${hit[0]}'?` : '';
  };
  function stream(seed) {
    let s = seed >>> 0 || 1;
    return () => {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hash(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
    return h >>> 0;
  }

  // ══════════════════════════ harmony ═══════════════════════════════════════
  const ROMAN = ['VII', 'VI', 'IV', 'V', 'III', 'II', 'I'],
    RDEG = { I: 0, II: 1, III: 2, IV: 3, V: 4, VI: 5, VII: 6 },
    EXTS = ['', '7', 'maj7', 'M7', '9', 'maj9', 'add9', 'sus2', 'sus4', 'sus', 'dim', '6', '5'];
  function intervals(minor, ext) {
    const b = minor ? [0, 3, 7] : [0, 4, 7];
    if (ext === '7') return b.concat(10);
    if (ext === 'maj7' || ext === 'M7') return b.concat(11);
    if (ext === '9') return b.concat(10, 14);
    if (ext === 'maj9') return b.concat(11, 14);
    if (ext === 'add9') return b.concat(14);
    if (ext === 'sus2') return [0, 2, 7];
    if (ext === 'sus4' || ext === 'sus') return [0, 5, 7];
    if (ext === 'dim') return [0, 3, 6];
    if (ext === '6') return b.concat(9);
    if (ext === '5') return [0, 7];
    return b;
  }
  /** The scale degree (0…6) whose pitch class is nearest to pc in this key and mode. */
  function degOf(pc, key, mode) {
    let best = 0,
      bd = 99;
    for (let d = 0; d < 7; d++) {
      const x = (((key + mode[d] - pc) % 12) + 12) % 12,
        dist = Math.min(x, 12 - x);
      if (dist < bd) (bd = dist), (best = d);
    }
    return best;
  }
  /**
   * One chord token → { root (pitch class), ints, bass, name, roman: bool } or { error }. A roman numeral counts in the
   * mode's own scale ('VI' in a minor key is the major chord on its sixth step), upper case major, lower case minor,
   * with b / # and an extension (7 maj7 9 maj9 add9 sus2 sus4 dim 6 5); a chord name is absolute (Am, F, Cmaj7, G/B).
   */
  function chordOf(tok, key, mode) {
    const s = String(tok).trim();
    for (const rn of ROMAN) {
      const m = new RegExp(`^([b#]?)(${rn}|${rn.toLowerCase()})(.*)$`).exec(s);
      if (!m) continue;
      if (!EXTS.includes(m[3])) continue;
      const minor = m[2] === m[2].toLowerCase(),
        pc = (((key + mode[RDEG[rn]] + (m[1] === 'b' ? -1 : m[1] === '#' ? 1 : 0)) % 12) + 12) % 12;
      return { root: pc, bass: pc, ints: intervals(minor, m[3]), name: s, roman: true, minor };
    }
    const c = /^([A-G][#b]?)(m(?!aj))?([^/]*)(?:\/([A-G][#b]?))?$/.exec(s);
    if (c && NOTE[c[1]] != null && EXTS.includes(c[3]) && (c[4] == null || NOTE[c[4]] != null))
      return { root: NOTE[c[1]], bass: c[4] != null ? NOTE[c[4]] : NOTE[c[1]], ints: intervals(!!c[2], c[3]), name: s, roman: false, minor: !!c[2] };
    return { error: `cannot read the chord ${quote(s)} — a chord is a roman numeral (I, V, vi, IV, bVII, ii7, Imaj7) or a name (Am, F, C, G7, Dm7, Cmaj7, G/B); extensions: ${EXTS.filter(Boolean).join(' ')}` };
  }
  /** `progression` as written → { tokens } or { error }: a list of strings, or one string split on spaces, commas and bars. */
  function progressionOf(v) {
    const toks = Array.isArray(v) ? v : typeof v === 'string' ? v.split(/[\s,|]+/).filter(Boolean) : null;
    if (!toks || !toks.length || toks.some(t => typeof t !== 'string')) return { error: `a list of chords, one a bar — ['I', 'V', 'vi', 'IV'] or 'Am F C G' — got ${quote(v)}` };
    if (toks.length > 32) return { error: `at most 32 chords (one a bar), got ${toks.length}` };
    const probe = toks.map(t => chordOf(t, 0, MODES.major));
    const bad = probe.findIndex(c => c.error);
    if (bad >= 0) return { error: probe[bad].error.replace('cannot read', `[${bad}]: cannot read`) };
    if (probe.some(c => c.roman) && probe.some(c => !c.roman)) return { error: `roman numerals and chord names are mixed (${toks.join(' ')}) — write one or the other` };
    // major or minor: a roman progression says it with its tonic chord (I or i) — 'ii V I' is major, and one without a
    // tonic says nothing (the genre's own mode); chord names say it with their first chord
    const roman = probe[0].roman,
      home = probe.find(c => c.root === 0);
    return { tokens: toks, roman, minor: roman ? (home ? home.minor : null) : probe[0].minor, first: probe[0].root };
  }

  // ══════════════════════════ notes as data ═════════════════════════════════
  const LEN = { w: 4, h: 2, q: 1, e: 0.5, s: 0.25 };
  /**
   * "E4 q, G4 e, r q, A4 h." → { notes: [{ note (MIDI or null: a rest), beats }], beats } or { error }. A pitch is a
   * letter, an optional # or b and an octave (C4 is middle C); r is a rest; a length is w h q e s (whole … sixteenth), a
   * dot after it for half as long again (q.), or a number of beats (1.5).
   */
  function notesOf(v) {
    const parts = Array.isArray(v) ? v : String(v).split(/[,;\n]+/),
      out = [];
    let total = 0;
    for (let k = 0; k < parts.length; k++) {
      const raw = String(parts[k]).trim();
      if (!raw) continue;
      const m = /^(?:([A-Ga-g])([#b]?)(-?\d)|([rR]|-))\s+(?:([whqes])(\.?)|(\d+(?:\.\d+)?))$/.exec(raw);
      if (!m) return { error: `[${k}]: cannot read the note ${quote(raw)} — a note is a pitch (C4, F#3, Bb5; r for a rest) and a length (w h q e s, q. dotted, or beats: 1.5), e.g. 'E4 q, G4 e, r e, A4 h'` };
      const beats = m[5] ? LEN[m[5]] * (m[6] ? 1.5 : 1) : +m[7];
      if (!(beats >= 0.125 && beats <= 16)) return { error: `[${k}]: ${quote(raw)} lasts ${beats} beats — a note lasts 0.125–16 beats` };
      let note = null;
      if (m[1]) {
        note = 12 * (+m[3] + 1) + NOTE[m[1].toUpperCase() + m[2]];
        if (!(note >= 24 && note <= 108)) return { error: `[${k}]: ${quote(raw)} is outside C1–C8` };
      }
      out.push({ note, beats });
      total += beats;
    }
    if (!out.some(n => n.note != null)) return { error: `no notes in ${quote(v)} — e.g. 'E4 q, G4 e, r e, A4 h'` };
    return { notes: out, beats: total };
  }

  // ══════════════════════════ reading the scene file ════════════════════════
  const names = () => Object.keys(GENRES);
  const genreName = v => (typeof v === 'string' ? (GENRES[v] ? v : GENRES[ALIAS[v.toLowerCase()]] ? ALIAS[v.toLowerCase()] : GENRES[v.toLowerCase()] ? v.toLowerCase() : null) : null);
  /**
   * Does the video play a genre, and how? meta: the page's //@ keys (meta.music parsed), video: the definition →
   * { cfg, problems }: cfg null (no genre) or { genre, feel, energy, swing, inst: { role: name | null }, progression,
   * melody, motif, sections, scale, key (pitch class or null), minor }.
   */
  function read(meta, video) {
    const problems = [],
      bad = p => problems.push(p),
      mm = (meta && isObj(meta.music) && meta.music) || {},
      vm = video && isObj(video.music) ? video.music : {},
      I = R.instruments,
      want = vm.genre != null ? vm.genre : mm.genre;
    if (want == null || want === false) {
      for (const k of GENRE_KEYS) if (vm[k] != null) bad(`music.${k}: ${k === 'sections' ? 'the sections of a genre score' : 'a key of a genre score'} — it needs a genre: //@music genre=lofi, or music: { genre: 'lofi' } (the genres: ${names().join(' ')})`);
      if (mm.energy != null) bad(`//@music energy=${mm.energy}: a key of a genre score — add genre=<${names().join('|')}>`);
      return { cfg: null, problems };
    }
    const g = genreName(want);
    if (!g) {
      bad(`${vm.genre != null ? 'music.genre' : '//@music genre'}: no genre ${quote(want)}${typeof want === 'string' ? mean(want, names()) : ''} (the genres: ${names().join(' ')})`);
      return { cfg: null, problems };
    }
    const G = GENRES[g],
      cfg = { genre: g, feel: null, energy: 0.6, swing: null, inst: Object.assign({}, G.inst), progression: null, melody: 'auto', motif: null, seed: 0, sections: 'auto', scale: null, key: null, minor: null };
    for (const k of Object.keys(vm)) if (!KNOWN.includes(k)) bad(`music: no key '${k}'${mean(k, KNOWN)} (a genre score takes ${['genre', 'key', 'tempo', 'scale'].concat(GENRE_KEYS).join(', ')})`);
    if (isObj(vm.arrange)) bad(`music.arrange: a genre arranges the score itself — write its keys on music: { sections, feel, instruments: { drums: false }, motif } instead of music.arrange`);
    if (vm.arrange === false || vm.arrange === 'off' || mm.arrange === 'off') bad(`${mm.arrange === 'off' ? '//@music arrange=off' : 'music.arrange: false'}: a genre is an arranged score — remove it, or the genre`);
    if (vm.feel != null) {
      const f = genreName(vm.feel);
      if (f) cfg.feel = f;
      else bad(`music.feel: another genre's groove — no genre ${quote(vm.feel)}${typeof vm.feel === 'string' ? mean(vm.feel, names()) : ''} (the genres: ${names().join(' ')})`);
    }
    const en = vm.energy != null ? vm.energy : mm.energy != null ? +mm.energy : null;
    if (en != null) {
      if (num(en) && en >= 0 && en <= 1) cfg.energy = en;
      else bad(`${vm.energy != null ? 'music.energy' : '//@music energy'}: 0…1 (0 sparse and soft, 1 dense and hard; default 0.6) — got ${quote(vm.energy != null ? vm.energy : mm.energy)}`);
    }
    if (vm.swing != null) {
      if (num(vm.swing) && vm.swing >= 0 && vm.swing <= 0.5) cfg.swing = vm.swing;
      else bad(`music.swing: 0…0.5 of a sixteenth (0 straight; ${g} plays ${G.swing}) — got ${quote(vm.swing)}`);
    }
    if (vm.tempo != null && !(num(+vm.tempo) && +vm.tempo >= 40 && +vm.tempo <= 200)) bad(`music.tempo: 40–200 BPM — got ${quote(vm.tempo)}`);
    if (vm.key != null) {
      const m = /^([A-G][#b]?)(m?)$/.exec(String(vm.key));
      if (m && NOTE[m[1]] != null) {
        cfg.key = NOTE[m[1]];
        if (m[2]) cfg.minor = true;
      } else bad(`music.key: a note name (C, F#, Bb) or a minor key (Am, Ebm) — got ${quote(vm.key)}`);
    } else if (mm.key != null && /^[A-G][#b]?m$/.test(String(mm.key))) cfg.minor = true; // //@music key=Am: the root is the score's key, the mode minor
    const sc = vm.scale != null ? vm.scale : mm.scale;
    if (sc != null) {
      if (MODES[sc]) cfg.scale = sc;
      else bad(`music.scale: no scale ${quote(sc)}${typeof sc === 'string' ? mean(sc, Object.keys(MODES)) : ''} (the scales: ${Object.keys(MODES).join(' ')})`);
    }
    if (vm.instruments != null) {
      if (!isObj(vm.instruments)) bad(`music.instruments: { lead: 'epiano', bass: '808', drums: 'lofi' | false, chords, pad, arp } — got ${quote(vm.instruments)}`);
      else
        for (const role of Object.keys(vm.instruments)) {
          const v = vm.instruments[role];
          if (!ROLES.includes(role)) {
            bad(`music.instruments: no part '${role}'${mean(role, ROLES)} (the parts: ${ROLES.join(', ')})`);
            continue;
          }
          if (v === false || v === null) {
            cfg.inst[role] = null;
            continue;
          }
          if (role === 'drums') {
            const kits = I ? Object.keys(I.KITS) : names();
            if (typeof v === 'string' && kits.includes(v)) cfg.inst.drums = v;
            else bad(`music.instruments.drums: a kit or false — no kit ${quote(v)}${typeof v === 'string' ? mean(v, kits) : ''} (the kits: ${kits.join(' ')})`);
            continue;
          }
          const all = I ? Object.keys(I.INSTRUMENTS) : [],
            isBass = n => I && I.INSTRUMENTS[n].roles.includes('bass'),
            fit = all.filter(n => (role === 'bass' ? isBass(n) : !isBass(n)));
          if (typeof v !== 'string' || !all.includes(v)) bad(`music.instruments.${role}: no instrument ${quote(v)}${typeof v === 'string' ? mean(v, all) : ''} (for ${role}: ${fit.join(' ')})`);
          else if (!fit.includes(v)) bad(`music.instruments.${role}: '${v}' is ${isBass(v) ? 'a bass' : 'not a bass'} — for ${role}: ${fit.join(' ')}`);
          else cfg.inst[role] = v;
        }
    }
    if (vm.progression != null) {
      const p = progressionOf(vm.progression);
      if (p.error) bad(`music.progression: ${p.error}`);
      else {
        cfg.progression = p.tokens;
        if (cfg.minor == null && cfg.scale == null && p.minor != null) cfg.minor = p.roman ? p.minor : p.minor && (cfg.key == null || cfg.key === p.first);
        if (!p.roman && cfg.key == null && mm.key == null) cfg.key = p.first; // chord names without a key: the first chord's root is home
      }
    }
    for (const k of ['melody', 'motif']) {
      const v = vm[k];
      if (v == null) continue;
      if (k === 'melody' && (v === 'auto' || v === true)) cfg.melody = 'auto';
      else if (k === 'melody' && v === false) cfg.melody = false;
      else if (Number.isInteger(v)) k === 'melody' ? (cfg.seed = v) : (cfg.motif = v);
      else if (typeof v === 'string' || Array.isArray(v)) {
        const n = notesOf(v);
        if (n.error) bad(`music.${k}${n.error.startsWith('[') ? '' : ': '}${n.error}`);
        else cfg[k] = n;
      } else bad(`music.${k}: ${k === 'melody' ? "'auto', false, " : ''}a whole number (another ${k}) or notes as data ('E4 q, G4 e, r e, A4 h') — got ${quote(v)}`);
    }
    if (vm.sections != null) {
      if (vm.sections === 'auto') cfg.sections = 'auto';
      else if (Array.isArray(vm.sections) && vm.sections.length) {
        vm.sections.forEach((row, n) => {
          const p = `music.sections[${n}]`;
          if (!Array.isArray(row) || row.length !== 2) bad(`${p}: a row is [time, section] — e.g. ['3:0', 'drop'] — got ${quote(row)}`);
          else if (!SECTION_NAMES.includes(row[1])) bad(`${p}[1]: no section ${quote(row[1])}${typeof row[1] === 'string' ? mean(row[1], SECTION_NAMES) : ''} (the sections: ${SECTION_NAMES.join(', ')})`);
        });
        cfg.sections = vm.sections;
        if (vm.form != null && vm.form !== false) bad('music.sections and music.form both write the sections — keep one (the genre follows a form when there is one)');
      } else bad(`music.sections: 'auto' or rows [[time, section], …] — got ${quote(vm.sections)}`);
    }
    return { cfg, problems };
  }

  // ══════════════════════════ the melody ════════════════════════════════════
  /**
   * The hook from a seed: two bars on one of the genre's rhythms → { rhythm, onsets, lengths, call, answer, vary }: per
   * note a height in scale steps above the bar's chord root. Notes on a beat (and long notes) are strong: an even height
   * (root, third, fifth, octave: a chord tone); the others move by step between them. The call ends open (third or fifth),
   * the answer keeps the call's first bar and ends home on the root; `vary` is the call with one weak note turned.
   */
  function hook(seed, rhyName, energy) {
    const r = stream(seed),
      pool = RHY[rhyName] || RHY.pop,
      order = pool.map((p, k) => [k, (p.match(/x/g) || []).length]).sort((a, b) => a[1] - b[1]), // sparse … busy
      pick = energy == null ? Math.floor(r() * pool.length) : clamp(Math.round(energy * (pool.length - 1) + (r() - 0.5) * 1.6), 0, pool.length - 1),
      rhythm = pool[energy == null ? pick : order[pick][0]].padEnd(32, '.').slice(0, 32),
      onsets = [],
      lengths = [];
    for (let k = 0; k < 32; k++)
      if (rhythm[k] === 'x') {
        let e = k + 1;
        while (e < 32 && rhythm[e] === '-') e++;
        onsets.push(k);
        lengths.push(e - k);
      }
    const n = onsets.length,
      strong = onsets.map((k, j) => k % 4 === 0 || lengths[j] >= 4 || j === 0),
      shape = ['arch', 'rise', 'fall', 'wave'][Math.floor(r() * 4)],
      dirAt = j => {
        const u = n > 1 ? j / (n - 1) : 0;
        return shape === 'arch' ? (u < 0.5 ? 1 : -1) : shape === 'rise' ? 1 : shape === 'fall' ? -1 : Math.sin(u * Math.PI * 2 + 0.3) >= 0 ? 1 : -1;
      };
    const walk = (from, a, b, end) => {
      const out = [];
      let p = from,
        leap = 0;
      for (let j = a; j < b; j++) {
        if (p == null) p = shape === 'fall' ? 4 : r() < 0.5 ? 2 : 4;
        else {
          const x = r(),
            dir = leap ? -Math.sign(leap) : r() < 0.78 ? dirAt(j) : -dirAt(j),
            size = leap ? 1 : x < 0.62 ? 1 : x < 0.9 ? 2 : 3;
          leap = size >= 3 ? dir * size : 0;
          p += dir * size;
        }
        p = clamp(p, -3, 9);
        if (strong[j] && p % 2 !== 0) p += dirAt(j) > 0 && p < 9 ? 1 : -1; // a strong note is a chord tone
        if (j === b - 1 && end != null) p = end;
        out.push(p);
      }
      return out;
    };
    const firstBar = onsets.filter(k => k < 16).length,
      call = walk(null, 0, n, r() < 0.6 ? 2 : 4),
      answer = call.slice(0, firstBar).concat(walk(firstBar ? call[firstBar - 1] : null, firstBar, n, 0)),
      vary = call.slice();
    // the variation: one weak note of the call takes its other neighbour
    const weak = onsets.map((_, j) => j).filter(j => !strong[j] && j > 0 && j < n - 1);
    if (weak.length) {
      const j = weak[Math.floor(r() * weak.length)];
      vary[j] = vary[j] + (vary[j] > vary[j - 1] ? -2 : 2);
    }
    return { rhythm, onsets, lengths, strong, call, answer, vary, shape };
  }

  // ══════════════════════════ composing ═════════════════════════════════════
  /** 16-step pattern → [{ step, ch, len }]. */
  function hits(pat) {
    const out = [];
    if (!pat) return out;
    for (let k = 0; k < pat.length && k < 16; k++) {
      const c = pat[k];
      if (c === '.' || c === '-') continue;
      let e = k + 1;
      while (e < pat.length && pat[e] === '-') e++;
      out.push({ step: k, ch: c, len: e - k });
    }
    return out;
  }
  /** The automatic sections over n bars (modules/arrange.js's plan; its own small fallback without it). */
  function autoRows(n, o) {
    if (R.arrange && R.arrange.auto) return R.arrange.auto(n, o);
    if (n < 4) return [[0, 'verse']];
    const d = clamp(o.peak == null ? Math.round(n * 0.6) : o.peak, 2, n - 2);
    return [[0, o.loop ? 'verse' : 'intro'], [1, 'verse'], [d - 1, 'build'], [d, 'drop'], [n - 1, 'outro']].filter((x, k, a) => !k || x[0] > a[k - 1][0]);
  }

  /**
   * The genre score as data (pure). ctx: { cfg (read()'s), bars, beat, duration, key (pitch class), seed, loop, peak (the
   * drop's bar or null), form ([{ bar, name }] or null), rows ([[bar, name]] written, or null), cuts ([seconds]: the
   * scene starts), inside (t → is the narrator speaking: voicescore), space } → { score (for Reel.instruments.render),
   * sections, chords: [{ t, notes, name, root }], melody: [{ t, dur, note, strong, role }], hook, key, mode, instruments }.
   */
  function compose(ctx) {
    const cfg = ctx.cfg,
      G = GENRES[cfg.genre],
      F = cfg.feel ? GENRES[cfg.feel] : G, // the groove's source
      I = R.instruments,
      bars = ctx.bars,
      beat = ctx.beat,
      bar = beat * 4,
      step = beat / 4,
      Dur = ctx.duration == null ? bars * bar : ctx.duration,
      loop = !!ctx.loop,
      e = cfg.energy,
      TZ = typeof ctx.tension === 'function' ? ctx.tension : null,
      key = cfg.key != null ? cfg.key : ctx.key || 0,
      modeName = cfg.scale || (cfg.minor === true ? (MODES[G.mode][2] === 3 ? G.mode : 'minor') : cfg.minor === false && cfg.progression ? (MODES[G.mode][2] === 4 ? G.mode : 'major') : G.mode),
      mode = MODES[modeName],
      minorish = mode[2] === 3,
      seed = (ctx.seed >>> 0) ^ hash('genre:' + cfg.genre),
      r = stream(seed),
      swing = cfg.swing != null ? cfg.swing : F.swing || 0,
      inst = cfg.inst,
      scaleAt = n => mode[((n % 7) + 7) % 7] + 12 * Math.floor(n / 7);
    // ── sections ──
    let rows;
    if (ctx.form && ctx.form.length) {
      rows = ctx.form.map(s => [s.bar, s.name === 'landing' ? 'outro' : s.name]);
      if (rows[0][0] > 0) rows.unshift([0, 'verse']);
    } else if (ctx.rows && ctx.rows.length) {
      rows = ctx.rows.slice().sort((a, b) => a[0] - b[0]);
      if (rows[0][0] > 0) rows.unshift([0, loop ? 'verse' : 'intro']);
    } else {
      rows = autoRows(bars, { loop, peak: ctx.peak });
      // the ending belongs to the last scene: the outro starts on the bar line nearest its cut (when that is 1–4 bars out)
      const cuts = ctx.cuts || [],
        lastCut = cuts.length ? cuts[cuts.length - 1] : null,
        o = rows.findIndex(x => x[1] === 'outro');
      if (!loop && lastCut != null && o > 0) {
        const ob = Math.round(lastCut / bar);
        if (bars - ob >= 1 && bars - ob <= 4 && ob > rows[o - 1][0]) rows[o][0] = ob;
      }
    }
    const sections = rows
      .filter((x, k) => x[0] < bars && (!k || x[0] > rows[k - 1][0]))
      .map((x, k, all) => {
        const endBar = k + 1 < all.length ? all[k + 1][0] : bars;
        return { name: x[1], bar: x[0], endBar, t: r6(x[0] * bar), end: r6(endBar * bar) };
      });
    const secAt = b => sections.find(s => b >= s.bar && b < s.endBar) || sections[sections.length - 1];
    // ── the last bar: an ending that rings (a loop has none) ──
    let endBar = bars - 1;
    if (!loop && bars >= 3 && Dur - endBar * bar < 1.8) endBar = bars - 2;
    if (loop || bars < 2) endBar = Infinity;
    // ── harmony: one chord a bar (or every chordRate bars), each section from its progression's head ──
    const user = cfg.progression,
      rate = user ? 1 : G.chordRate || 1,
      parse = toks => toks.map(t => chordOf(t, key, mode)),
      progs = { verse: parse(user || G.prog.verse), drop: parse(user || G.prog.drop) },
      home = chordOf(minorish === (G.home[0] === 'i') ? G.home : minorish ? 'i' : 'I', key, mode),
      dom = chordOf(minorish === (MODES[G.mode][2] === 3) ? G.dom : minorish ? 'v' : 'V', key, mode),
      chordsAt = [];
    for (let b = 0; b < bars; b++) {
      const sec = secAt(b),
        list = sec.name === 'drop' || sec.name === 'breakdown' ? progs.drop : progs.verse;
      let c = list[Math.floor((b - sec.bar) / rate) % list.length];
      if (b >= endBar) c = home;
      else if (!loop && !user && b === endBar - 1 && bars >= 4) c = dom; // a cadence into the last bar
      else if (loop && b === bars - 1 && bars > 1 && !(user && bars % user.length === 0)) c = dom; // the loop turns back: V → I at the seam
      chordsAt.push(c);
    }
    let centre = 62;
    const voiced = chordsAt.map((c, b) => {
      if (b && chordsAt[b - 1] === c && b < endBar) return null; // held: the voicing before
      const tones = c.ints.length >= 5 ? c.ints.slice(1) : c.ints,
        upper = [...new Set(tones.map(iv => {
          let m = 60 + ((c.root + iv) % 12);
          while (m < centre - 6) m += 12;
          while (m >= centre + 6) m -= 12;
          return m;
        }))].sort((x, y) => x - y);
      centre = lerp(centre, upper.reduce((s, m) => s + m, 0) / upper.length, 0.5);
      let bass = 36 + c.bass;
      if (bass > 45) bass -= 12;
      // a guitar's voicing: from the root in the third octave upward
      const strum = [];
      let m = 48 + c.root - (c.root > 7 ? 12 : 0);
      strum.push(m);
      for (let k = 1; k < 5; k++) {
        const iv = c.ints[k % c.ints.length] + 12 * Math.floor(k / c.ints.length);
        strum.push(48 + c.root - (c.root > 7 ? 12 : 0) + (iv < strum[strum.length - 1] - m ? iv + 12 : iv));
      }
      return { upper, bass, strum: [...new Set(strum)].sort((x, y) => x - y) };
    });
    for (let b = 1; b < bars; b++) if (!voiced[b]) voiced[b] = voiced[b - 1];
    const pcs = c => c.ints.map(iv => (c.root + iv) % 12);
    // ── tracks ──
    const T = {};
    // where a role sits in the mix (dB under the drums), moved by the genre's own gain against the role's usual one
    const ROLE_DB = { drums: [0, 0.95], bass: [-2, 0.9], lead: [-3, 0.62], chords: [-6.5, 0.65], arp: [-9, 0.45], pad: [-10, 0.5] },
      roleDb = (role, gain) => ROLE_DB[role][0] + (gain == null ? 0 : 20 * Math.log10(gain / ROLE_DB[role][1]));
    const track = (id, name, extra) => {
      if (!name) return null;
      const m = Object.assign({}, (G.mix && G.mix[id === 'stabs' || id === 'brass' ? 'pad' : id]) || {}, extra);
      T[id] = { id, kind: 'inst', inst: name, gain: 1, db: roleDb(id === 'stabs' || id === 'brass' ? 'pad' : id, m.gain), pan: m.pan || 0, rev: m.rev || 0, dly: m.dly || 0, side: 0, chorus: m.chorus || 0, eq: m.eq || null, width: m.width, notes: [], only: m.in || null, sideAmt: m.side || 0 };
      return T[id];
    };
    const tChords = track('chords', inst.chords),
      tPad = track('pad', inst.pad),
      tBass = track('bass', inst.bass),
      tLead = track('lead', cfg.melody === false ? null : inst.lead),
      tArp = track('arp', (G.arp || F.arp) && inst.arp),
      kit = inst.drums,
      dm = Object.assign({ gain: 1, rev: 0.08 }, G.mix && G.mix.drums),
      drums = { id: 'drums', kind: 'drums', kit: kit || 'pop', gain: 1, db: roleDb('drums', dm.gain * lerp(0.82, 1.06, e)), rev: dm.rev, dly: 0, side: 0, eq: dm.eq || null, hits: [] },
      fxT = { id: 'fx', kind: 'drums', kit: kit || 'pop', gain: 1, db: -9, rev: 0.3, dly: 0, side: 0, hits: [] },
      kicks = [],
      melody = [],
      strumI = tChords && I && I.INSTRUMENTS[inst.chords] && I.INSTRUMENTS[inst.chords].strum,
      velK = lerp(0.78, 1.06, e),
      hum = amt => (amt ? (r() - 0.5) * 2 * amt : 0),
      at = (t, k) => t + k * step + (k % 2 ? swing * step : 0),
      hookSeed = (seed * 31 + 7 + (Number.isInteger(cfg.motif) ? cfg.motif : cfg.seed || 0) * 977) >>> 0,
      H = hook(hookSeed, (G.lead && G.lead.rhy) || 'pop', e),
      LD = G.lead || {},
      range = LD.range || [67, 86],
      written = cfg.melody && cfg.melody.notes ? cfg.melody : null,
      motif = !written && cfg.motif && cfg.motif.notes ? cfg.motif : null,
      drum = (voice, t, vel, pan, extra) => drums.hits.push(Object.assign({ t: r6(Math.max(0, t)), voice, vel: +clamp(vel, 0.05, 1).toFixed(3), pan: pan || 0 }, extra));
    let prevBass = null;
    const dens2 = (L, name) => {
      // energy moves the density: a quiet score keeps the drop's kit light, a hot one opens the verse's hats
      if (name === 'drop' && e < 0.3) return 'light';
      return L.dens;
    };
    for (let b = 0; b < bars; b++) {
      const t = b * bar,
        sec = secAt(b),
        si = sections.indexOf(sec),
        last = b === sec.endBar - 1,
        next = sections[si + 1] || (loop ? sections[0] : null),
        lastSection = si === sections.length - 1,
        L = loop && lastSection && sec.name === 'outro' ? TURNAROUND : SECTIONS[sec.name],
        u = (b - sec.bar + 0.5) / Math.max(1, sec.endBar - sec.bar),
        lv = x => (Array.isArray(x) ? lerp(x[0], x[1], u) : x),
        dens = dens2(L, sec.name),
        c = chordsAt[b],
        V = voiced[b],
        vel = lv(L.vel) * velK,
        ending = b >= endBar,
        changes = !b || chordsAt[b - 1] !== c || b === sec.bar,
        on = tr => tr && (!tr.only || tr.only.includes(sec.name));
      if (ending) {
        if (b > endBar) continue;
        // the last bar: everything lands on the home chord on its downbeat and rings to the end
        const hold = Math.max(beat, Dur - t + 0.5);
        if (tChords) (strumI ? V.strum : V.upper).forEach((m, k) => tChords.notes.push({ t: r6(t + k * (strumI ? 0.022 : 0.01)), dur: hold, note: m, vel: 0.85 * velK }));
        if (tPad) V.upper.forEach(m => tPad.notes.push({ t: r6(t), dur: hold, note: m, vel: 0.7 }));
        if (tBass) tBass.notes.push({ t: r6(t), dur: hold, note: V.bass, vel: 0.85 });
        if (tArp && !tChords) V.upper.forEach((m, k) => tArp.notes.push({ t: r6(t + k * step), dur: hold, note: m + ((G.arp && G.arp.oct) || 0), vel: 0.7 }));
        if (tLead && !written) {
          let m = 60 + c.root;
          while (m < range[0]) m += 12;
          tLead.notes.push({ t: r6(t), dur: Math.min(hold, bar), note: m, vel: 0.8 * velK });
          melody.push({ t: r6(t), dur: Math.min(hold, bar), note: m, strong: true, role: 'end' });
        }
        if (kit) {
          drum('kick', t, 0.9, 0);
          drum('crash', t, 0.6, 0);
          kicks.push(t);
        }
        continue;
      }
      // ── chords: the comping instrument ──
      if (on(tChords) && L.chords > 0) {
        const pat = (cfg.feel && F.comp[dens] ? F.comp : G.comp)[dens],
          hs = hits(pat);
        hs.forEach((h, n) => {
          const tt = at(t, h.step) + hum(G.human),
            soft = h.ch === 's',
            v = (soft ? 0.5 : h.ch === 'X' ? 1 : 0.8) * vel * L.chords * lerp(0.9, 1, r()),
            dur = Math.max(step * 0.5, h.len * step * (G.hold || 0.9));
          if (/[0-9]/.test(h.ch)) {
            const pool = V.upper,
              k = +h.ch,
              m = pool[k % pool.length] + 12 * Math.floor(k / pool.length);
            tChords.notes.push({ t: r6(tt), dur: r6(dur), note: strumI ? m - 12 : m, vel: +(v * (h.step % 4 === 0 ? 1 : 0.82)).toFixed(3), pan: ((k % 3) - 1) * 0.12 });
            return;
          }
          const up = strumI && (h.step % 4 === 2 || soft), // an upstroke: the top strings, high to low
            ns = strumI ? (up ? V.strum.slice(-3).reverse() : V.strum) : V.upper,
            roll = G.roll || 0;
          ns.forEach((m, k) => tChords.notes.push({ t: r6(tt + k * roll * (strumI ? 1 : 0.7)), dur: r6(dur), note: m, vel: +(v * (strumI && k === 0 && !up ? 1 : 0.92)).toFixed(3) }));
        });
      }
      // ── the pad: the chord held, re-bowed when it changes ──
      if (on(tPad) && L.pad > 0 && inst.pad && !G.stabs && !G.brass) {
        if (changes) {
          let len = 1;
          while (b + len < sec.endBar && chordsAt[b + len] === c && b + len < endBar) len++;
          V.upper.forEach(m => tPad.notes.push({ t: r6(t), dur: r6(len * bar + 0.12), note: m, vel: +(0.72 * L.pad * lerp(0.9, 1.05, e)).toFixed(3) }));
        }
      }
      // brass hits / stabs over the groove (funk, orchestral): the pad instrument on a pattern
      const st = G.stabs || G.brass;
      if (on(tPad) && st && L.pad > 0)
        for (const h of hits(st[dens])) V.upper.forEach(m => tPad.notes.push({ t: r6(at(t, h.step)), dur: r6(Math.max(step * 0.9, h.len * step * 0.9)), note: m, vel: +(0.85 * vel).toFixed(3) }));
      if (on(tPad) && st && L.pad > 0 && !hits(st[dens]).length && G.brass && sec.name !== 'drop' && changes) {
        // orchestral: outside the brass hits the section still breathes on strings — a held chord, softer
        let len = 1;
        while (b + len < sec.endBar && chordsAt[b + len] === c && b + len < endBar) len++;
        V.upper.forEach(m => tPad.notes.push({ t: r6(t), dur: r6(len * bar + 0.1), note: m, vel: +(0.5 * L.pad).toFixed(3) }));
      }
      // ── the bass ──
      if (tBass && L.bass > 0) {
        const nextRoot = b + 1 < bars ? voiced[b + 1].bass : loop ? voiced[0].bass : V.bass,
          third = V.bass + c.ints[1 % c.ints.length],
          seventh = V.bass + (c.ints.includes(10) ? 10 : c.ints.includes(11) ? 11 : minorish ? 10 : 9);
        for (const h of hits(F.bass[dens])) {
          const n = h.ch === '5' ? V.bass + 7 : h.ch === 'O' ? V.bass + 12 : h.ch === '3' ? third : h.ch === '7' ? seventh : h.ch === 'a' ? nextRoot + (nextRoot > V.bass ? -1 : 1) : V.bass,
            tt = at(t, h.step),
            dur = Math.max(step * 0.6, h.len * step * 0.94),
            note = { t: r6(tt), dur: r6(dur), note: n, vel: +((h.ch === 'O' ? 0.95 : h.ch === 'a' ? 0.7 : 0.85) * lerp(0.85, 1, L.bass) * lerp(0.9, 1, r())).toFixed(3) };
          if (prevBass && prevBass.note !== n && tt - (prevBass.t + prevBass.dur) < step * 0.6 && I && I.INSTRUMENTS[inst.bass] && I.INSTRUMENTS[inst.bass].glide) note.from = prevBass.note;
          tBass.notes.push(note);
          prevBass = note;
        }
      }
      // ── the arpeggio ──
      const AR = G.arp || F.arp;
      if (on(tArp) && AR && L.arp > 0 && AR.in.includes(sec.name) && !(e < 0.3 && sec.name !== 'drop')) {
        const pool = V.upper.concat(V.upper[0] + 12),
          n = pool.length;
        if (AR.pattern === 'block') {
          if (changes) V.upper.forEach((m, k) => tArp.notes.push({ t: r6(t + k * 0.008), dur: r6(bar * 0.95), note: m, vel: +(0.6 * L.arp * vel).toFixed(3) }));
        } else {
          const per = AR.rate,
            total = 4 * per * (sec.name === 'build' && last && per < 4 ? 2 : 1),
            seq = AR.pattern === 'travis' ? [0, 2, 1, 2, 0, 3, 1, 2] : null;
          for (let s = 0; s < total; s++) {
            let idx;
            if (seq) idx = seq[s % seq.length] % n;
            else if (AR.pattern === 'updown') {
              const cyc = Math.max(1, 2 * n - 2),
                p = s % cyc;
              idx = p < n ? p : cyc - p;
            } else idx = s % n;
            const k16 = (s * 16) / total,
              tt = t + k16 * step + (Math.round(k16) % 2 && Number.isInteger(k16) ? swing * step : 0);
            tArp.notes.push({ t: r6(tt), dur: r6((bar / total) * AR.len), note: pool[idx] + AR.oct, vel: +((s % per === 0 ? 0.8 : 0.6) * L.arp * vel).toFixed(3), pan: s % 2 ? 0.18 : -0.18 });
          }
        }
      }
      // ── the kit ──
      if (kit) {
        const fillHere = last && next && next !== sec && b > 0 && F.fill !== 'none',
          roll = fillHere && sec.name === 'build',
          fillFrom = roll ? 0 : e > 0.75 ? 8 : 12,
          part = (name, voice, level, pat, pan, hm) => {
            if (!(level > 0) || !pat) return;
            for (const h of hits(pat)) {
              if (fillHere && h.step >= fillFrom && name !== 'kick' && name !== 'hat') continue; // the fill takes their place
              if (fillHere && roll && name === 'hat') continue;
              const ghost = h.ch === 'g',
                v = (ghost ? 0.32 : h.ch === 'X' ? 1 : 0.8) * level * lerp(0.86, 1, r()) * (name === 'hat' && h.step % 4 ? 0.8 : 1),
                tt = at(t, h.step) + (name === 'kick' ? 0 : hum(hm == null ? F.human : hm)) + (name === 'snr' && !ghost ? F.lag || 0 : 0);
              if (h.ch === 'r' || h.ch === 't') {
                const k = h.ch === 'r' ? 2 : 3;
                for (let q = 0; q < k * 2; q++) drum(voice, at(t, h.step) + (q * step * 2) / (k * 2), v * lerp(0.6, 1, q / (k * 2 - 1)), pan);
                continue;
              }
              drum(voice, tt, v, pan);
              if (name === 'kick') kicks.push(r6(tt));
              if (name === 'snr' && F.layer && !ghost) drum(F.layer, tt + 0.004, v * 0.6, 0);
            }
          };
        const hot = e >= 0.8 && sec.name === 'verse';
        part('kick', 'kick', L.kick, F.kick[dens], 0);
        part('snr', F.backbeat, L.snr * (F.snrLevel || 1), F.snr[dens], 0);
        part('hat', 'hat', L.hat, hot ? F.hat.full : F.hat[dens], 0.22);
        part('ohat', 'ohat', e < 0.3 ? 0 : L.ohat, F.ohat[dens], 0.22);
        part('perc', 'perc', L.perc, F.perc[dens], -0.3);
        part('shk', 'shaker', L.shk * 0.8, F.shk[dens], 0.32, 0.004);
        if (F.toms) part('tom', 'tom', L.kick || (sec.name === 'intro' ? 0.6 : 0), F.toms[dens], -0.1);
        if (fillHere && !roll) {
          const n = 16 - fillFrom;
          for (let k = 0; k < n; k++) {
            const q = k / Math.max(1, n - 1),
              tt = at(t, fillFrom + k);
            if (F.fill === 'tom') {
              if (n > 4 && k % 2 && k < n - 3) continue;
              drum('tom', tt, lerp(0.55, 1, q), lerp(-0.35, 0.35, q), { tone: lerp(1.5, 0.8, q) });
            } else if (F.fill === 'hat') {
              drum('hat', tt, lerp(0.5, 0.95, q), 0.22);
              drum('hat', tt + step / 2, lerp(0.45, 0.9, q), 0.22);
            } else {
              if (n > 4 && k % 2 && k < n - 4) continue;
              drum('snare', tt, lerp(0.45, 1, q), 0);
            }
          }
        }
        if (roll) {
          // the build's last bar: a roll that thickens (eighths, then sixteenths) and swells
          for (let k = 0; k < 16; k++) {
            if (k < 8 && k % 2) continue;
            drum(F.fill === 'hat' ? 'hat' : 'snare', at(t, k), lerp(0.3, 1, k / 15), 0);
            if (F.fill === 'hat' && k >= 8) drum('hat', at(t, k) + step / 2, lerp(0.3, 1, k / 15), 0.22);
          }
        }
        const prev = sections[si - 1];
        if (b === sec.bar && (sec.name === 'drop' || (sec.name === 'verse' && b > 0 && prev && prev.name !== 'intro'))) drum('crash', t, sec.name === 'drop' ? 0.85 : 0.5, 0);
      }
      // ── transitions ──
      if (last && next && next !== sec && b > 0) {
        if (next.name === 'drop') {
          fxT.hits.push({ t: r6(t), voice: 'riser', vel: 0.55 * lerp(0.7, 1.1, e), pan: 0, dur: r6(bar) });
          fxT.hits.push({ t: r6(t + 2 * beat), voice: 'revcym', vel: 0.5, pan: 0.1, dur: r6(2 * beat) });
        } else if (next.name === 'verse' || next.name === 'build' || (loop && lastSection)) fxT.hits.push({ t: r6(t + 2 * beat), voice: 'revcym', vel: 0.38, pan: -0.1, dur: r6(2 * beat) });
      }
      if (b === sec.bar && b > 0) {
        if (sec.name === 'drop' && G.impact && e >= 0.3) fxT.hits.push({ t: r6(t), voice: 'impact', vel: 0.75, pan: 0 });
        if (sec.name === 'breakdown') fxT.hits.push({ t: r6(t), voice: 'downer', vel: 0.4, pan: 0, dur: r6(Math.min(2 * bar, 4)) });
      }
      // ── the lead ──
      if (tLead && L.lead && !written && !motif) {
        const pb = (b - sec.bar) % 8, // the place in an eight-bar period: call · answer · call varied · answer
          phrase = Math.floor(pb / 2) % 4,
          half = pb % 2,
          hint = L.lead === 'hint',
          sparse = LD.sparse && sec.name !== 'drop' && e < 0.85,
          plays = hint ? b === sec.bar : sec.name === 'breakdown' ? phrase % 2 === 0 : sparse ? phrase < 2 : true;
        if (plays) {
          const heights = phrase === 0 ? H.call : phrase === 2 ? H.vary : H.answer,
            lvl = hint ? 0.55 : L.lead,
            up = sec.name === 'drop' && LD.double ? 12 : 0,
            d = degOf(c.root, key, mode),
            base = 60 + key,
            idx = H.onsets.map((k, j) => j).filter(j => Math.floor(H.onsets[j] / 16) === half && !(hint && j > 3)),
            raw = idx.map(j => base + scaleAt(d + heights[j])),
            mid = raw.length ? raw.slice().sort((x, y) => x - y)[Math.floor(raw.length / 2)] : 0,
            shift = 12 * Math.round(((range[0] + range[1]) / 2 - mid) / 12),
            tones = pcs(c);
          idx.forEach((j, q) => {
            let m = raw[q] + shift;
            if (H.strong[j] && !tones.includes(((m % 12) + 12) % 12)) {
              // a strong note is a chord tone: the nearest one (a chord outside the scale moves it)
              for (let off = 1; off <= 6; off++) {
                if (tones.includes((((m - off) % 12) + 12) % 12)) {
                  m -= off;
                  break;
                }
                if (tones.includes((((m + off) % 12) + 12) % 12)) {
                  m += off;
                  break;
                }
              }
            }
            while (m < range[0]) m += 12;
            while (m > range[1]) m -= 12;
            const k = H.onsets[j] % 16,
              tt = at(t, k),
              dur = Math.max(step * 0.5, H.lengths[j] * step * (LD.legato || 0.9)),
              v = +((H.strong[j] ? 0.9 : 0.74) * lvl * vel * lerp(0.92, 1, r())).toFixed(3),
              role = hint ? 'hint' : sec.name === 'drop' ? 'hook' : phrase === 0 ? 'call' : phrase === 2 ? 'vary' : 'answer';
            // the hook in the drop is doubled an octave up, softer (never shrill: not above C7)
            tLead.notes.push({ t: r6(tt), dur: r6(dur), note: m, vel: clamp(v, 0.05, 1) });
            if (up && m + up <= 96) tLead.notes.push({ t: r6(tt), dur: r6(dur), note: m + up, vel: clamp(v * 0.5, 0.05, 1), pan: -0.2 });
            melody.push({ t: r6(tt), dur: r6(dur), note: m, strong: H.strong[j], role, bar: b, j, phrase });
          });
        }
      }
    }
    // ── a written melody or motif: the notes as data, exactly ──
    const line = written || motif;
    if (tLead && line) {
      const period = motif ? Math.max(4, Math.ceil(line.beats / 4 / 2) * 2 * 2) * beat : line.beats * beat; // a motif returns every four bars (longer: its own length rounded up to two)
      for (const sec of sections) {
        const L = SECTIONS[sec.name];
        if (!L.lead) continue;
        const hint = L.lead === 'hint',
          secEnd = Math.min(sec.end, endBar === Infinity ? Infinity : endBar * bar + bar);
        for (let t0 = sec.t; t0 < secEnd - 1e-6; t0 += period) {
          let tt = t0;
          for (const n of line.notes) {
            const dur = n.beats * beat;
            if (tt >= secEnd - 1e-6) break;
            if (n.note != null) {
              const v = clamp((hint ? 0.5 : L.lead) * 0.82 * velK, 0.05, 1),
                up = motif && sec.name === 'drop' && LD.double ? 12 : 0;
              tLead.notes.push({ t: r6(tt), dur: r6(Math.min(dur, secEnd - tt) * 0.96), note: n.note + up, vel: +v.toFixed(3) });
              if (up) tLead.notes.push({ t: r6(tt), dur: r6(dur * 0.96), note: n.note, vel: +(v * 0.55).toFixed(3), pan: -0.2 });
              melody.push({ t: r6(tt), dur: r6(dur), note: n.note + up, written: n.note, strong: true, role: motif ? 'motif' : 'written' });
            }
            tt += dur;
          }
          if (hint) break;
        }
      }
    }
    // ── hits on the cuts: a cut that lands on the grid is marked (a crash on a bar line, an accent on a beat) ──
    const cutHits = [];
    if (kit)
      for (const ct of ctx.cuts || []) {
        if (!(ct > 0.05) || ct >= Math.min(Dur, endBar * bar) - 0.05) continue;
        const kb = Math.round(ct / beat),
          tb = kb * beat;
        if (Math.abs(tb - ct) > 0.035) continue;
        const onBar = kb % 4 === 0,
          sec = secAt(Math.floor(tb / bar + 1e-6));
        if (drums.hits.some(h => h.voice === 'crash' && Math.abs(h.t - tb) < 0.05)) {
          cutHits.push({ t: r6(tb), voice: 'crash', had: true });
          continue;
        }
        const quiet = sec.name === 'intro' || sec.name === 'breakdown' || sec.name === 'outro',
          // a tension curve marks a cut as hard as the curve stands there: a calm cut goes by unmarked, a hot one crashes
          zk = TZ ? TZ(tb) : null,
          hk = zk == null ? 1 : clamp((zk - 0.25) / 0.25, 0, 1);
        if (hk <= 0) continue;
        drum(onBar ? 'crash' : 'ohat', tb, (onBar ? 0.5 : 0.6) * (quiet ? 0.7 : 1) * hk, 0.1, { cut: true });
        if (onBar && !quiet && (zk == null || zk >= 0.5) && !kicks.some(k => Math.abs(k - tb) < 0.03)) {
          drum('kick', tb, 0.85, 0);
          kicks.push(r6(tb));
        }
        cutHits.push({ t: r6(tb), voice: onBar ? 'crash' : 'ohat' });
      }
    // ── a tension curve (ctx.tension: t → 0…1): every note and hit plays as hard as the curve stands at it (× 1 at 0.5) ──
    if (TZ) {
      const vk = t => 0.62 + 0.76 * clamp(TZ(t), 0, 1),
        scale = n => {
          const k = vk(n.t);
          if (Math.abs(k - 1) > 1e-9) n.vel = +clamp(n.vel * k, 0.05, 1).toFixed(3);
        };
      for (const id of ['chords', 'pad', 'bass', 'arp', 'lead']) if (T[id]) T[id].notes.forEach(scale);
      drums.hits.forEach(h => h.cut || scale(h));
    }
    // ── the narrator (voicescore: { follow }): the lead steps back under a phrase, the arpeggio thins ──
    if (typeof ctx.inside === 'function') {
      const sp = ctx.space == null ? 0.7 : ctx.space;
      if (tLead) for (const n of tLead.notes) if (ctx.inside(n.t)) n.vel = +clamp(n.vel * (1 - 0.65 * sp), 0.05, 1).toFixed(3);
      if (tArp) tArp.notes = tArp.notes.filter((n, k) => !(ctx.inside(n.t) && sp > 0.3 && k % 2));
      if (tChords) for (const n of tChords.notes) if (ctx.inside(n.t)) n.vel = +clamp(n.vel * (1 - 0.25 * sp), 0.05, 1).toFixed(3);
    }
    // ── the mix ──
    const MX = G.mix || {},
      pumpAmt = (MX.pump || 0) * lerp(0.7, 1.15, e),
      tracks = [];
    for (const id of ['chords', 'pad', 'bass', 'arp', 'lead']) {
      const tr = T[id];
      if (!tr || !tr.notes.length) continue;
      tr.side = kit && pumpAmt > 0 ? clamp(tr.sideAmt || (id === 'lead' ? 0 : pumpAmt * 0.5), 0, 0.9) : 0;
      tr.notes.sort((a, b2) => a.t - b2.t);
      delete tr.only;
      delete tr.sideAmt;
      tracks.push(tr);
    }
    if (kit && drums.hits.length) {
      drums.hits.sort((a, b2) => a.t - b2.t);
      tracks.push(drums);
    }
    if (fxT.hits.length) tracks.push(fxT);
    const DL = Object.assign({ div: 0.75, fb: 0.3, wet: 0.5 }, MX.delay),
      score = {
        sr: ctx.sr || 48000,
        duration: Dur,
        beat,
        loop,
        seed,
        level: ctx.level == null ? -16 : ctx.level,
        tracks,
        kicks: kicks.sort((a, b2) => a - b2),
        texture: MX.vinyl ? { vinyl: MX.vinyl } : null,
        mix: { reverb: Object.assign({ decay: 1.8, wet: 0.85, damp: 0.35 }, MX.reverb), delay: { time: DL.div * beat, fb: DL.fb, wet: DL.wet, damp: DL.damp }, pump: { release: Math.min(0.22, beat * 0.4) }, master: Object.assign({}, MX.master) },
      };
    melody.sort((a, b2) => a.t - b2.t);
    return {
      score,
      sections,
      chords: chordsAt.map((c, b) => ({ t: r6(b * bar), bar: b, name: c.name, root: c.root, pcs: pcs(c), notes: [voiced[b].bass + 12].concat(voiced[b].upper), section: secAt(b).name })),
      melody,
      hook: H,
      cutHits,
      key,
      keyName: PC[key] + (minorish ? 'm' : ''),
      mode: modeName,
      scale: [...new Set(MODES[modeName].map(v => (key + v) % 12).concat(...chordsAt.map(pcs)))].sort((x, y) => x - y),
      swing,
      lag: F.lag || 0,
      endBar: endBar === Infinity ? null : endBar,
      genre: cfg.genre,
      feel: cfg.feel || cfg.genre,
      energy: e,
      instruments: Object.assign({}, inst, { lead: cfg.melody === false ? null : inst.lead }),
    };
  }

  /**
   * A score with no video around it (`reely music demo`, the sheet, a test): o { genre, seconds, key ('D', 'Am'), tempo,
   * energy, seed, loop, … any `music` key } → compose()'s result, its sections laid out automatically.
   */
  function demo(o = {}) {
    const m = Object.assign({}, o);
    for (const k of ['seconds', 'seed', 'loop']) delete m[k];
    const rd = read({ music: {} }, { music: m.genre ? m : Object.assign({ genre: 'pop' }, m) });
    if (rd.problems.length) throw new Error(rd.problems[0]);
    const G = GENRES[rd.cfg.genre],
      tempo = +o.tempo || G.tempo,
      beat = 60 / tempo,
      bar = beat * 4,
      want = o.seconds || 30,
      bars = Math.max(1, Math.round(want / bar)),
      duration = o.loop ? bars * bar : Math.max(want, 2);
    return Object.assign(compose({ cfg: rd.cfg, bars, beat, duration, key: rd.cfg.key == null ? 0 : rd.cfg.key, seed: o.seed == null ? 1 : o.seed, loop: !!o.loop, peak: null, cuts: [] }), { tempo, bars, duration });
  }

  /** The genre a score is written in — its data (mood, tempo, …) — from //@music genre= or the video's music.genre; else null. */
  const of = (mm, vm) => {
    const g = (vm && vm.genre) || (mm && mm.genre);
    return typeof g === 'string' ? GENRES[ALIAS[g.toLowerCase()] || g.toLowerCase()] || null : null;
  };
  const api = { of, read, compose, demo, hook, chordOf, progressionOf, notesOf, hits, GENRES, SECTIONS, MODES, RHY, SECTION_NAMES, ROLES, ALIAS, names };
  const def = R.extend({
    id: 'genres',
    order: 65,
    about:
      "music by genre — `//@music genre=lofi key=D tempo=80` (or `music: { genre, key, tempo, feel, energy, swing, instruments: { lead, bass, drums, chords, pad, arp }, progression, melody, motif, sections }`): a genre is an instrument set, grooves, a harmonic language, a melody written by rules and a mix preset, composed as data and rendered by Reel.instruments into the music bus; a written progression or melody is played exactly; the hook returns at the drop, the last bar resolves home (a loop turns back at its seam)",
    keys: { meta: ['music'] },
    validate(video, env) {
      const meta = (env && env.meta) || root.__PAGE_META__ || root.__VIDEO_META__ || {};
      const got = read(meta, video);
      if (got.cfg && meta.music && meta.music.file) got.problems.push(`//@music file=${meta.music.file} replaces the score, so there is no genre to play — remove genre= (or the file)`);
      if (got.cfg && video && video.voicescore && video.voicescore.follow && video.voicescore.harmony === true) got.problems.push("voicescore.harmony: a genre keeps its own harmony (its progression is the song) — with a genre the score follows the voice with space and fills only: remove harmony: true");
      return got.problems;
    },
    catalog: [
      {
        title: 'Genres (`//@music genre=<name>`, or `music: { genre }` next to `scenes`; a genre implies `arrange=on`)',
        columns: ['genre', 'tempo · scale', 'instruments (chords · pad · bass · lead · arp · kit)', 'what it is'],
        rows: Object.keys(GENRES).map(n => {
          const G = GENRES[n],
            i = G.inst;
          return [n, `${G.tempo} · ${G.mode}`, [i.chords, i.pad, i.bass, i.lead, G.arp ? i.arp : null, i.drums].map(x => x || '—').join(' · '), G.about];
        }),
      },
      {
        title: 'Genre keys (`music: { genre: \'lofi\', … }`)',
        columns: ['key', 'default', 'what it does'],
        rows: [
          ['genre', '—', Object.keys(GENRES).join(' ') + ' (also `orchestral-lite`)'],
          ['key · tempo · scale', "//@music's, else the genre's", "the key (`'D'`, or `'Am'` for a minor key), BPM 40–200, and a scale (" + Object.keys(MODES).join(' ') + ')'],
          ['feel', 'the genre', "another genre's groove — its drum and bass patterns and swing — under this genre's instruments and harmony (`feel: 'trap'`)"],
          ['energy', '0.6', '0…1: how hard and how dense it plays — the kit\'s level, the velocities, the pump; under 0.3 the drop keeps the light groove, from 0.8 the verse opens its hats'],
          ['swing', "the genre's", '0…0.5 of a sixteenth: how late the off sixteenths fall'],
          ['instruments', "the genre's", "`{ lead, chords, pad, arp, bass, drums }`: an instrument per part (see \"Instruments\"), a kit for `drums`, `false` to leave a part out"],
          ['progression', "the genre's", "one chord a bar, played exactly: roman numerals in the scale (`['I', 'V', 'vi', 'IV']`, `'i VI III VII'`, `bVII`, `ii7`, `Imaj7`) or names (`'Am F C G'`, `G/B`); the last bar still resolves home (a loop's turns back)"],
          ['melody', "'auto'", "`'auto'` (written by rules), a whole number (another one), notes as data — `'E4 q, G4 e, r e, A4 h'`: pitch + length w h q e s, dotted `q.`, or beats — played exactly and looped, or `false` (no lead)"],
          ['motif', '—', 'the hook: a whole number (another hook) or notes as data; it returns every four bars and an octave up at the drop'],
          ['sections', "'auto'", "`'auto'` (the drop on the tension peak, the outro on the last scene) or rows `[[time, section], …]` on bar lines: " + SECTION_NAMES.join(' ')],
        ],
      },
      {
        title: 'Sections of a genre score',
        columns: ['section', 'what it plays'],
        rows: SECTION_NAMES.map(n => [n, SECTIONS[n].about]),
      },
      {
        title: 'Instruments (`music: { instruments: { lead: \'epiano\' } }`; all synthesised in modules/instruments.js)',
        columns: ['instrument', 'parts', 'what it is'],
        rows: R.instruments ? R.instruments.list().instruments.map(i => [i.name, i.roles.join(' '), i.about]) : [],
      },
      {
        title: 'Drum kits (`music: { instruments: { drums: \'lofi\' } }`)',
        columns: ['kit', 'what it is'],
        rows: R.instruments ? R.instruments.list().kits.map(k => [k.name, k.about]) : [],
      },
    ],
  });
  for (const k of Object.keys(api)) if (!(k in def)) def[k] = api[k];
  R.genres = def;
})(typeof window !== 'undefined' ? window : globalThis);
