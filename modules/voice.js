/*!
 * modules/voice.js — narration styles as data: who reads the video, and how
 * ─────────────────────────────────────────────────────────────────────────────
 * The voice is recorded by `reely narrate` (tools/voicestyle.py makes the delivery, tools/prosody.py reads the
 * directions); this module is its page side — the keys, their checks, and what the picture and the mix need to know:
 *
 *   //@voice hype                          the whole video in a preset (explainer hype calm story news friendly whisper
 *                                          trailer kid british natural) — or `dialog`: a host and a guest
 *   voice: 'calm'                          a scene: a preset, a member of `voices`, or a speaker (`reely voices list`)
 *   voice: { preset, speaker, speed 0.6…1.6, pitch −3…3 st, energy −9…6 dB, pause 0.3…3 ×, style: a chain }
 *   voices: { host: 'explainer', guest: { preset: 'friendly', place: 0.6 } }      the people of a dialogue (next to scenes)
 *   say: [{ who: 'host', text: 'Why is the sky blue?' }, { who: 'guest', text: 'Because of the air.' }]
 *                                          a scene two people share; the scene's say is the parts joined, so captions,
 *                                          anchors and kinetic type read it as one sentence
 *   say: 'One. [pause 0.5] Two… [slow] three. [/slow]'     directions to the voice: never spoken, shown or counted
 *
 * Without `say` parts the members of a dialogue take turns scene by scene (a scene's `voice: 'guest'` gives it the turn).
 * A member's `place` (−1 left … 1 right) pans their voice through modules/mic.js — written, or ±0.6 for the first two
 * members when the video says `mic: 'auto'`. A video that writes none of these keys is untouched.
 */
(function (root) {
  'use strict';
  const R = root.Reel;
  if (!R || !R.extend) return;

  // the names tools/voicestyle.py knows (tests/unit/voicestyle_test.py holds the two lists together)
  const PRESETS = ['natural', 'explainer', 'hype', 'calm', 'story', 'news', 'friendly', 'whisper', 'trailer', 'kid', 'british', 'asmr'],
    CHAINS = ['natural', 'broadcast', 'warm', 'bright', 'deep', 'open', 'close', 'soft'],
    KEYS = ['preset', 'speaker', 'speed', 'pitch', 'energy', 'pause', 'style', 'place'],
    RANGES = { speed: [0.6, 1.6], pitch: [-3, 3], energy: [-9, 6], pause: [0.3, 3], place: [-1, 1] },
    DIRECTIONS = ['pause', 'slow', 'fast', 'soft', 'loud'],
    DIALOG = ['host', 'guest'],
    PLACE = 0.6, // a dialogue's first two members under mic: 'auto'
    MARK = /\[([^\[\]]*)\]/g;
  const quote = v => (typeof v === 'string' ? `'${v}'` : JSON.stringify(v)),
    isObj = v => v && typeof v === 'object' && !Array.isArray(v),
    num = v => typeof v === 'number' && isFinite(v);
  const near = (k, names) => {
    const n = R.synth && R.synth.near ? R.synth.near(String(k), names) : null;
    return n ? ` — did you mean '${n[0]}'?` : '';
  };

  /** The words of a say as written — what the manifest times: the directions in square brackets left out. */
  const words = text => {
    const s = String(text == null ? '' : text).replace(MARK, ' ').trim();
    return s ? s.split(/\s+/) : [];
  };
  /** What is wrong with a say's directions (the grammar of tools/prosody.py), or null. */
  function directions(text) {
    const s = String(text == null ? '' : text),
      open = [];
    let m;
    MARK.lastIndex = 0;
    while ((m = MARK.exec(s))) {
      const b = m[1].toLowerCase().trim().replace(/\s+/g, ' ');
      const p = /^(?:pause ?)?(\d+(?:\.\d+)?|\.\d+) ?s?$/.exec(b);
      if (b === 'pause' || (p && (b.startsWith('pause') || b.endsWith('s')))) {
        const sec = p ? parseFloat(p[1]) : 0.4;
        if (!(sec >= 0.05 && sec <= 3)) return `[${m[1]}]: a pause lasts 0.05–3 s`;
      } else if (DIRECTIONS.includes(b) && b !== 'pause') open.push(b);
      else if (b === '/' || (b[0] === '/' && DIRECTIONS.includes(b.slice(1).trim()))) {
        const name = b.slice(1).trim();
        if (!open.length || (name && !open.includes(name))) return `[${m[1]}] closes a direction that is not open`;
        if (name) open.splice(open.lastIndexOf(name), 1);
        else open.pop();
      } else
        return `[${m[1]}]: not a direction to the voice${near(b.replace(/^\//, '').split(' ')[0], DIRECTIONS)} — [pause 0.4] · [slow]…[/slow] · [fast]…[/fast] · [soft]…[/soft] · [loud]…[/loud] (square brackets are never spoken: write (…) for words on screen)`;
    }
    if (/[\[\]]/.test(s.replace(MARK, ''))) return 'a square bracket without its partner — directions to the voice are written [pause 0.4], [slow] … [/slow]';
    if (open.length) return `[${open[open.length - 1]}] is never closed — end it with [/${open[open.length - 1]}]`;
    return null;
  }

  /** `say: [{ who, text }]` → the scene's say as one string, the parts kept as `dialog`. */
  function normalise(def) {
    if (!def || !Array.isArray(def.scenes) || !def.scenes.some(s => isObj(s) && Array.isArray(s.say))) return def;
    return Object.assign({}, def, {
      scenes: def.scenes.map(s => {
        if (!isObj(s) || !Array.isArray(s.say)) return s;
        const parts = s.say.map(p => (isObj(p) ? { who: p.who, text: p.text == null ? '' : String(p.text) } : { who: null, text: String(p == null ? '' : p) }));
        return Object.assign({}, s, { say: parts.map(p => p.text.trim()).join(' '), dialog: parts });
      }),
    });
  }
  const own = R.video;
  R.video = def => own(normalise(def));

  const metaVoice = env => String(((env && env.meta) || root.__PAGE_META__ || {}).voice || '').trim();
  /** The video's cast: its `voices`, under them the host and the guest of //@voice dialog. → { name: spec } */
  function castOf(video, env) {
    const cast = {};
    if (metaVoice(env).split(/\s+/)[0] === 'dialog') DIALOG.forEach(k => (cast[k] = {}));
    if (isObj(video && video.voices)) for (const k of Object.keys(video.voices)) cast[k] = video.voices[k];
    return cast;
  }
  /** Who speaks each scene: [[{ who, n }]] — the members of the cast in turn, `n` the words of each part. */
  function turns(video, env) {
    const cast = castOf(video, env),
      order = Object.keys(cast);
    let turn = 0;
    return (Array.isArray(video.scenes) ? video.scenes : []).map(s => {
      if (!isObj(s) || s.say == null) return [];
      if (Array.isArray(s.dialog) && s.dialog.length) {
        const last = s.dialog[s.dialog.length - 1].who;
        if (order.includes(last)) turn = order.indexOf(last) + 1;
        return s.dialog.map(p => ({ who: order.includes(p.who) ? p.who : null, n: words(p.text).length }));
      }
      const n = words(s.say).length;
      if (typeof s.voice === 'string' && order.includes(s.voice)) {
        turn = order.indexOf(s.voice) + 1;
        return [{ who: s.voice, n }];
      }
      if (s.voice != null || !order.length) return [{ who: null, n }];
      return [{ who: order[turn++ % order.length], n }];
    });
  }
  /**
   * Where each member's voice is panned, for modules/mic.js: [{ i, t0, t1, place, who }] on the video's timeline — a
   * member's written `place`, or ±PLACE for the first two under a video-level mic 'auto'. ctx: { starts, D, narration }.
   */
  function places(video, ctx = {}) {
    const cast = castOf(video, ctx),
      order = Object.keys(cast);
    if (!order.length) return [];
    const auto = video.mic === 'auto' || (isObj(video.mic) && video.mic.place === 'auto'),
      placeOf = who => {
        const c = cast[who];
        if (isObj(c) && num(c.place)) return c.place;
        const k = order.indexOf(who);
        return auto && order.length >= 2 && k < 2 ? (k ? PLACE : -PLACE) : 0;
      };
    if (!order.some(placeOf)) return [];
    const starts = ctx.starts || [],
      nar = ctx.narration || (root.__VIDEO_META__ || {}).narration,
      out = [];
    turns(video, ctx).forEach((row, i) => {
      const t0 = starts[i],
        t1 = starts[i + 1] == null ? ctx.D : starts[i + 1],
        ws = (nar && nar.scenes && nar.scenes[i] && nar.scenes[i].words) || [];
      if (!num(t0) || !num(t1) || !row.length) return;
      let k = 0,
        from = t0;
      row.forEach((p, j) => {
        k += p.n;
        // a part ends half way between its last word and the next part's first
        const to = j === row.length - 1 || !ws[k - 1] || !ws[k] ? t1 : (ws[k - 1][2] + ws[k][1]) / 2,
          place = p.who ? placeOf(p.who) : 0;
        if (place && to > from) out.push({ i, t0: from, t1: j === row.length - 1 ? t1 : to, place, who: p.who });
        from = to;
      });
    });
    return out;
  }

  function checkSpec(v, where, cast, out, member) {
    if (typeof v === 'string') {
      if (!v.trim()) out.push(`${where}: a preset's name, a member of \`voices\` or a speaker — got ''`);
      else if (member && !PRESETS.includes(v) && !/^[ab][fm]_[a-z]+$/.test(v) && near(v, PRESETS)) out.push(`${where}: ${quote(v)} is not a preset${near(v, PRESETS)} — ${PRESETS.join(' ')}`);
      return;
    }
    if (!isObj(v)) return void out.push(`${where}: a preset's name or { ${KEYS.slice(0, 7).join(', ')} } — got ${quote(v)}`);
    for (const k of Object.keys(v)) {
      if (!KEYS.includes(k) || (k === 'place' && !member)) out.push(`${where}: no key ${quote(k)}${near(k, KEYS)} — ${KEYS.slice(0, member ? 8 : 7).join(', ')}`);
      else if (RANGES[k] && !(num(v[k]) && v[k] >= RANGES[k][0] && v[k] <= RANGES[k][1])) out.push(`${where}.${k}: ${RANGES[k][0]} … ${RANGES[k][1]} — got ${quote(v[k])}`);
    }
    if (v.preset != null && !PRESETS.includes(v.preset)) out.push(`${where}.preset: no preset ${quote(v.preset)}${near(v.preset, PRESETS)} — ${PRESETS.join(' ')}`);
    if (v.style != null && !CHAINS.includes(v.style)) out.push(`${where}.style: no chain ${quote(v.style)}${near(v.style, CHAINS)} — ${CHAINS.join(' ')}`);
    if (v.speaker != null && typeof v.speaker !== 'string') out.push(`${where}.speaker: a speaker's name (\`reely voices list\`) — got ${quote(v.speaker)}`);
  }

  R.voice = { PRESETS, CHAINS, KEYS, words, directions, castOf, turns, places, normalise };
  R.extend({
    id: 'voice',
    order: 65,
    about:
      "narration styles — `//@voice <preset>` (explainer hype calm story news friendly whisper trailer kid british; `dialog`: a host and a guest), a scene's `voice: 'calm' | { preset, speaker, speed, pitch, energy, pause, style }`, the video's `voices: { host, guest }` and `say: [{ who, text }]` for two people in one scene; directions to the voice inside a say — `[pause 0.4]` `[slow]…[/slow]` `[fast]` `[soft]` `[loud]`, `…`, `*stars*` — are never spoken, shown or counted. `reely narrate` makes the voice (tools/voicestyle.py); a member's `place` pans it through modules/mic.js",
    keys: { scene: ['dialog'], video: ['voices'], audio: ['dialog', 'voices', 'voice'], meta: ['voice', 'narration'] },
    catalog: [
      {
        title: 'Voice presets (`//@voice <preset>`, `reely narrate --preset`, a scene\'s `voice`; `reely voices presets` prints each one\'s speaker and numbers, `reely voices sheet` measures them)',
        columns: ['preset', 'how it reads'],
        rows: [
          ['explainer', 'warm and clear, an even pace: the teacher who likes the subject'],
          ['hype', 'a fast, bright ad read: short pauses, hard emphasis, loud'],
          ['calm', 'slow and soft with long pauses: meditation, luxury'],
          ['story', 'a narrator telling it: the pace wanders, a beat before the word that matters'],
          ['news', 'crisp and authoritative: quick, level, little colour'],
          ['friendly', 'casual and bright, a friend explaining it (a young man)'],
          ['whisper (`asmr`)', 'soft and close, almost a whisper: slow, breathy, right at the microphone'],
          ['trailer', 'deep, slow and dramatic: in a world of long pauses'],
          ['kid', 'bright and young: higher, quicker, a shorter vocal tract'],
          ['british', 'a British reader, measured and clear'],
          ['natural', 'the default speaker, uncoloured: only the directions in the say are honoured (what a video with directions and no preset gets)'],
          ['dialog', 'not one voice but two: `host` (explainer) and `guest` (friendly) take turns scene by scene, or part by part with `say: [{ who, text }]`; `voices: { … }` names others'],
        ],
      },
      {
        title: "A voice (`voice: { … }` on a scene, a member of `voices`, or after the preset on the `//@voice` line as `speed=1.1 pitch=-1`)",
        columns: ['key', 'range', 'what it does'],
        rows: [
          ['preset', 'a name above', 'where the other fields start from (a scene that writes none keeps the video\'s)'],
          ['speaker', '`reely voices list`', 'who reads: a Kokoro speaker (the espeak-ng draft takes its accent and sex)'],
          ['speed', '0.6 … 1.6', 'the engine\'s own speaking speed'],
          ['pitch', '−3 … 3', 'semitones, the formants kept (the draft engine: its own pitch)'],
          ['energy', '−9 … 6', 'dB above or below the level every voice is brought to'],
          ['pause', '0.3 … 3', '× every silence: between sentences, at the commas the voice paused on'],
          ['style', CHAINS.join(' '), 'the broadcast chain: equaliser, de-esser, compressor (close and soft add breath)'],
          ['place', '−1 … 1', 'a member of `voices` only: where that voice is panned (modules/mic.js; at most ±0.45, equal power)'],
        ],
      },
      {
        title: 'Directions to the voice (inside a `say`; never spoken, never shown, never counted by a word anchor)',
        columns: ['write', 'what the voice does'],
        rows: [
          ['`[pause]` · `[pause 0.6]` · `[0.6s]`', 'a silence there (0.4 s unless it says; 0.05–3 s)'],
          ['`[slow] … [/slow]` · `[fast] … [/fast]`', 'those words × 1.18 / × 0.88 in length, the pitch kept'],
          ['`[soft] … [/soft]` · `[loud] … [/loud]`', '−4 dB / +2.5 dB'],
          ['`…` after a word', 'a long pause: the thought left hanging'],
          ['`*word*`', 'emphasis: a little longer and louder (and, in story and trailer, a beat of silence before it) — with a preset or any direction; a plain read leaves the stars to the type'],
        ],
      },
    ],
    validate(video, env) {
      const out = [],
        mv = metaVoice(env);
      if (mv) {
        const [name, ...rest] = mv.split(/\s+/);
        if (name !== 'dialog' && !PRESETS.includes(name)) out.push(`//@voice: no preset ${quote(name)}${near(name, PRESETS.concat('dialog'))} — ${PRESETS.filter(p => p !== 'asmr').join(' ')} dialog (\`reely voices presets\`)`);
        for (const kv of rest) {
          const [k, v] = kv.split('=');
          if (v == null || !KEYS.includes(k) || k === 'preset' || k === 'place' || name === 'dialog') out.push(`//@voice: cannot read ${quote(kv)} — after the preset: speed=1.1 pitch=-1 energy=2 pause=1.3 style=warm speaker=am_michael`);
          else if (RANGES[k] && !(isFinite(+v) && +v >= RANGES[k][0] && +v <= RANGES[k][1])) out.push(`//@voice ${k}=: ${RANGES[k][0]} … ${RANGES[k][1]} — got ${quote(v)}`);
          else if (k === 'style' && !CHAINS.includes(v)) out.push(`//@voice style=: no chain ${quote(v)}${near(v, CHAINS)} — ${CHAINS.join(' ')}`);
        }
      }
      if (video.voices != null) {
        if (!isObj(video.voices) || !Object.keys(video.voices).length) out.push(`voices: the people of the video by name — voices: { host: 'explainer', guest: { preset: 'friendly' } } — got ${quote(video.voices)}`);
        else for (const k of Object.keys(video.voices)) checkSpec(video.voices[k], `voices.${k}`, {}, out, true);
      }
      const cast = castOf(video, env),
        names = Object.keys(cast);
      (Array.isArray(video.scenes) ? video.scenes : []).forEach((s, i) => {
        if (!isObj(s)) return;
        const where = `scene ${i + 1}`;
        if (s.voice != null && !(typeof s.voice === 'string' && names.includes(s.voice))) checkSpec(s.voice, `${where}: voice`, cast, out, false);
        if (s.dialog != null) {
          if (!Array.isArray(s.dialog) || !s.dialog.length) out.push(`${where}: say: a sentence, or the parts of a dialogue [{ who: 'host', text: '…' }, …]`);
          else if (!names.length) out.push(`${where}: say: [{ who, text }] needs the people — voices: { host: 'explainer', guest: 'friendly' } next to \`scenes\`, or //@voice dialog`);
          else
            s.dialog.forEach((p, j) => {
              if (!names.includes(p.who)) out.push(`${where}: say[${j}].who: ${quote(p.who)} is not one of the video's voices${near(p.who, names)} — ${names.join(', ')}`);
              if (!words(p.text).length) out.push(`${where}: say[${j}].text: the words ${quote(p.who)} says`);
            });
        }
        if (typeof s.say === 'string' && s.say.includes('[')) {
          const bad = directions(s.say);
          if (bad) out.push(`${where}: say: ${bad}`);
        } else if (typeof s.say === 'string' && s.say.includes(']')) out.push(`${where}: say: a square bracket without its partner — directions to the voice are written [pause 0.4], [slow] … [/slow]`);
      });
      return out;
    },
  });
})(typeof window !== 'undefined' ? window : globalThis);
