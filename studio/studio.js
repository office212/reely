/* Reely Studio — the page. Plain JavaScript, no build step. Every element is made with el() (never innerHTML with data),
   every input has a <label>, the job status is announced politely, and nothing moves under prefers-reduced-motion. */
(function () {
  'use strict';

  const $ = id => document.getElementById(id);
  const S = {
    cat: null, name: null, data: null, video: null, meta: null, dirty: false, readOnly: null,
    job: null, source: null, seed: 0, topic: '', concepts: [], frameStamp: {},
    choices: {}, hist: [], hi: -1, saveGen: 0, rev: 0, saving: false, layoutVariant: {}, pipe: null, pipeTimer: null, variantSeed: 0,
  };
  const reduced = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ── small helpers ────────────────────────────────────────────────────────
  function el(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'text') e.textContent = v;
      else if (k === 'on') for (const [ev, fn] of Object.entries(v)) e.addEventListener(ev, fn);
      else if (k in e && typeof v !== 'string') e[k] = v;
      else e.setAttribute(k, v === true ? '' : String(v));
    }
    for (const k of kids.flat()) if (k != null && k !== false) e.append(k instanceof Node ? k : document.createTextNode(String(k)));
    return e;
  }
  const clone = v => JSON.parse(JSON.stringify(v));
  const isCode = v => v && typeof v === 'object' && !Array.isArray(v) && (('$expr' in v) || ('$fn' in v)) && Object.keys(v).length === 1;
  const codeText = v => v.$expr != null ? v.$expr : v.$fn;
  const say = msg => { const a = $('announce'); a.textContent = ''; setTimeout(() => { a.textContent = msg; }, 30); };

  async function api(path, body) {
    const opt = body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Reely-Studio': '1' }, body: JSON.stringify(body) };
    const r = await fetch(path, opt);
    let j = null;
    try { j = await r.json(); } catch (e) { j = { error: `the studio answered ${r.status}` }; }
    if (!r.ok) { const err = new Error(j.error || `error ${r.status}`); err.data = j; err.status = r.status; throw err; }
    return j;
  }
  function getPath(o, path) { return path.split('.').reduce((a, k) => (a && typeof a === 'object' ? a[k] : undefined), o); }
  function setPath(o, path, v) {
    const ks = path.split('.');
    let a = o;
    for (const k of ks.slice(0, -1)) { if (!a[k] || typeof a[k] !== 'object' || Array.isArray(a[k]) || isCode(a[k])) a[k] = {}; a = a[k]; }
    const last = ks[ks.length - 1];
    if (v === undefined || v === '') delete a[last]; else a[last] = v;
  }
  function parseKV(s) {
    const out = {};
    for (const part of String(s || '').trim().split(/\s+/)) { const m = part.match(/^([\w-]+)=(.*)$/); if (m) out[m[1]] = m[2]; }
    return out;
  }
  const kvText = o => Object.entries(o).filter(([, v]) => v !== '' && v != null).map(([k, v]) => `${k}=${v}`).join(' ');
  const words = t => (String(t || '').replace(/\*/g, '').match(/[\w'’-]+/g) || []).length;

  function setDirty(on) {
    S.dirty = on;
    $('dirty').textContent = on ? 'Unsaved changes — press Save (Ctrl+S).' : '';
  }

  // ── the catalog ──────────────────────────────────────────────────────────
  const BLOCK_FIELDS = {
    figure: [{ k: 'object', type: 'object', label: 'Picture' }, { k: 'label', label: 'Label under it' }, { k: 'note', label: 'Second line' }, { k: 'badge', label: 'Badge (?, !, ×40)' }],
    comparison: [{ k: 'left.object', type: 'object', label: 'Left picture' }, { k: 'left.label', label: 'Left label' }, { k: 'left.note', label: 'Left note' },
      { k: 'right.object', type: 'object', label: 'Right picture' }, { k: 'right.label', label: 'Right label' }, { k: 'right.note', label: 'Right note' },
      { k: 'vs', label: 'Chip between them' }, { k: 'highlight', type: 'choice', choices: ['', 'left', 'right'], label: 'Winner (underlined)' }],
    cutaway: [{ k: 'layers', type: 'lines', item: 'label', label: 'Layers, top to bottom — one per line' }, { k: 'shape', type: 'choice', choices: ['', 'bands', 'rings'], label: 'Shape' }],
    flow: [{ k: 'steps', type: 'lines', item: 'label', label: 'Steps — one per line' }, { k: 'direction', type: 'choice', choices: ['', 'down', 'right'], label: 'Direction' }],
    counter: [{ k: 'to', type: 'number', label: 'Counts to (required)' }, { k: 'from', type: 'number', label: 'Starts from' }, { k: 'prefix', label: 'Before the number ($, ×)' },
      { k: 'suffix', label: 'After the number (%, °C)' }, { k: 'unit', label: 'Unit under it' }, { k: 'label', label: 'What it means' }, { k: 'object', type: 'object', label: 'Picture above' }],
    timeline: [{ k: 'events', type: 'pairs', a: 'when', b: 'label', label: 'Events — one per line: when | what happened' }, { k: 'direction', type: 'choice', choices: ['', 'down', 'right'], label: 'Direction' }],
    zoom: [{ k: 'object', type: 'object', label: 'Picture' }, { k: 'detail.object', type: 'object', label: 'What the lens shows' }, { k: 'label', label: 'Label under the lens' }, { k: 'sourceLabel', label: 'Label beside the picture' }],
    graph: [{ k: 'kind', type: 'choice', choices: ['', 'bar', 'line'], label: 'Kind' }, { k: 'data', type: 'pairs', a: 'label', b: 'value', number: true, label: 'Data — one per line: label | value' },
      { k: 'unit', label: 'Unit after each value' }, { k: 'axis', label: 'Caption under the chart' }],
    kinetic: [{ k: 'style', type: 'choice', choices: ['', 'pop', 'slam', 'type', 'wave', 'stack', 'split'], label: 'How the words arrive' }],
    pin: [{ k: 'text', label: 'Label' }, { k: 'note', label: 'Second line' },
      { k: 'to', type: 'choice', choices: ['', 'head', 'face', 'eye', 'eyes', 'hand', 'left hand', 'chest', 'hips', 'feet', 'subject', 'waveform', 'head 2'], label: 'Points at (in the shot)' }],
  };
  Object.assign(BLOCK_FIELDS, {
    particles: [{ k: 'kind', type: 'choice', choices: ['', 'confetti', 'sparks', 'bubbles', 'dust', 'snow', 'rain', 'smoke', 'steam', 'stars', 'petals', 'leaves', 'icons'], label: 'What flies' },
      { k: 'emit', type: 'choice', choices: ['', 'area', 'fall', 'rise', 'point', 'line', 'burst', 'fountain', 'orbit', 'attract'], label: 'Where it comes from' },
      { k: 'burst', label: 'Bursts at (seconds or @word)' }, { k: 'count', type: 'number', label: 'How many' }, { k: 'object', type: 'object', label: 'Picture (for icons)' }],
    liquid: [{ k: 'container', type: 'choice', choices: ['', 'glass', 'beaker', 'flask', 'bottle', 'jar', 'tank', 'round', 'none'], label: 'Container' },
      { k: 'level', type: 'number', label: 'How full it ends (0 to 1)' }, { k: 'fillAt', label: 'Starts to fill at (seconds or @word)' }, { k: 'label', label: 'Label under it' },
      { k: 'note', label: 'Second line' }, { k: 'bubbles', type: 'number', label: 'Bubbles (a count)' }],
    fold: [{ k: 'style', type: 'choice', choices: ['', 'gatefold', 'accordion', 'corner'], label: 'How it is folded' }, { k: 'object', type: 'object', label: 'Picture on the card' },
      { k: 'label', label: 'Headline' }, { k: 'note', label: 'Second line' }],
  });
  const BLOCK_NAMES = { particles: 'Particles: confetti, sparks, snow…', liquid: 'A container that fills', fold: 'A card that unfolds', figure: 'One picture', comparison: 'Two things side by side', cutaway: 'A cross-section in layers', flow: 'Steps with arrows', counter: 'A big number that counts',
    timeline: 'Events on a line', zoom: 'Zoom into a detail', graph: 'A chart', kinetic: 'The narration as moving words', pin: 'A label pinned to the shot' };
  // what happens in a shot: a person's action and the world changing (the sentence parser's phrases; @word is a word of the say)
  const SHOT_ACTIONS = ['talking to camera', 'with her hair in a bun', 'with short hair', 'walks in from the left', 'walks in from the right', 'sitting on the sofa', 'leaning on the bench', 'holding a phone',
    'with a cup of coffee', 'with a microphone', 'rain starts at @word', 'snow starts at @word', 'turning to twilight at @word', 'turning to night at @word',
    'the lamp switches on at @word', 'breath vapour', 'phone screen lights her face at @word', 'a glowing waveform', 'rack focus on @word'];
  const SHOT_GROUPS = [['subjects', 'Subject'], ['sets', 'Place (set)'], ['lights', 'Light'], ['particles', 'In the air'], ['moves', 'Camera move'], ['sizes', 'Shot size'], ['looks', 'Colour look']];
  function shotPhrase(group, w) {   // the words the shot sentence parser reads unambiguously (styles/_models.js REAL.parse)
    if (group === 'sets') return ['snow', 'ice', 'sand', 'rock', 'water', 'street'].includes(w) ? `on ${w}` : w;
    if (group === 'particles') return { snow: 'snow falling', light: 'bokeh' }[w] || w;
    if (group === 'lights') return { loop: 'portrait light', rembrandt: 'rembrandt light', window: 'window light' }[w] || w;
    return w;
  }

  // ── the start: a topic, three concepts, a new video ─────────────────────
  async function getIdeas(seed) {
    const topic = $('topic').value.trim();
    if (!topic) { $('topic').focus(); status('Write your question first.', 'bad'); return; }
    S.topic = topic; S.seed = seed;
    status('The director is thinking…', 'run');
    $('get-ideas').disabled = true;
    try {
      const r = await api('/api/concepts', { topic, seed });
      S.concepts = r.concepts;
      showConcepts(r);
      status('Three ideas are ready. Choose one, then press Create the video.', 'ok');
    } catch (e) { status(e.message, 'bad'); } finally { $('get-ideas').disabled = false; }
  }
  function showConcepts(r) {
    const box = $('concepts');
    box.replaceChildren();
    const pals = Object.fromEntries((S.cat ? S.cat.palettes : []).map(p => [p.name, p]));
    r.concepts.forEach((c, i) => {
      const id = `concept-${c.rank}`;
      const pal = pals[c.palette];
      const sw = pal ? el('span', { class: 'swatches', 'aria-hidden': 'true' }, pal.colors.slice(0, 6).map(col => el('span', { style: `background:${col}` }))) : null;
      const st = (S.cat ? S.cat.styles : []).find(x => x.name === c.style);
      box.append(el('label', { class: 'concept', for: id },
        st && st.thumb ? el('img', { class: 'concept-thumb', src: `/api/thumb/style/${encodeURIComponent(c.style)}.png`, alt: '', width: 150, height: 267, loading: 'lazy' }) : null,
        el('span', { class: 'pick' }, el('input', { type: 'radio', name: 'concept', id, value: c.rank, checked: i === 0, required: true, 'aria-describedby': `${id}-d` }),
          `Idea ${c.rank}: ${c.label} (score ${c.score} of 100)`),
        el('dl', { id: `${id}-d` },
          el('dt', { text: 'Thesis' }), el('dd', { text: c.thesis }),
          el('dt', { text: 'Look' }), el('dd', {}, picked('c-style') ? `${picked('c-style')} (your choice)` : `${c.style} — ${c.look || ''}`),
          el('dt', { text: 'Colours' }), el('dd', {}, picked('c-palette') === 'auto' ? `${c.palette} — ${c.paletteAbout || ''}` : picked('c-palette') ? `${picked('c-palette')} (your choice)` : 'the look\'s own (your choice)', picked('c-palette') === 'auto' ? sw : null),
          el('dt', { text: 'Music' }), el('dd', { text: `${c.music.mood}, ${c.music.tempo} beats a minute, key of ${c.music.key}` }),
          el('dt', { text: 'Shape' }), el('dd', { text: `${c.tension} — ${c.tensionAbout || ''}` }),
          el('dt', { text: 'Length' }), el('dd', { text: (() => { const l = S.cat.lengths.find(x => String(x.seconds) === picked('c-length')), n = scriptLines().length;
            const len = n ? `your ${n} sentences` : l ? `about ${l.seconds} s, ${l.scenes} scenes (your choice)` : `about ${c.seconds} s, ${c.scenes} scenes`;
            return c.loop || $('c-loop').checked ? `a seamless loop: ${len}` : len; })() }),
          el('dt', { text: 'The moment' }), el('dd', { text: c.rewind.moment }))));
    });
    $('video-name').value = r.name;
    $('name-echo').textContent = r.name;
    $('ideas').hidden = false;
    const first = box.querySelector('input');
    if (first) first.focus();
  }
  async function createVideo(ev) {
    ev.preventDefault();
    const pick = +(document.querySelector('input[name="concept"]:checked') || {}).value || 1;
    const name = $('video-name').value.trim();
    if (!/^[a-z0-9][a-z0-9_-]*$/.test(name)) { $('video-name').focus(); status('The file name is small letters, digits and dashes.', 'bad'); return; }
    status('Writing the scenes…', 'run');
    $('create').disabled = true;
    try {
      const d = await api('/api/create', { topic: S.topic, seed: S.seed, pick, name, choices: startChoices(true), script: scriptLines() });
      await refreshList();
      showProject(d);
      showProblems(d.problems, d.warnings);
      status(`Created videos/${d.name}.scene.js. ${d.made && d.made.placeholder ? 'The narrator\'s lines are placeholders: write what each scene says' : 'Read each scene'}, then press Make my video.`, 'ok');
      const f = document.querySelector('#scenes textarea, #scenes input');
      if (f) f.focus();
    } catch (e) { status(e.message, 'bad'); } finally { $('create').disabled = false; }
  }

  // ── opening a video ─────────────────────────────────────────────────────
  async function refreshList() {
    const r = await api('/api/projects');
    const sel = $('open-video');
    const keep = S.name || sel.value;
    sel.replaceChildren(el('option', { value: '', text: 'Choose a video…' }),
      ...r.projects.map(p => el('option', { value: p.name, text: `${p.title} (${p.name}${p.readOnly ? ', read-only' : ''})` })));
    sel.value = keep || '';
    renderProjects(r.projects);
  }
  async function openVideo(name) {
    if (!name) return;
    if (S.dirty && !confirm('You have unsaved changes. Open another video and lose them?')) { $('open-video').value = S.name || ''; return; }
    try {
      const d = await api(`/api/projects/${encodeURIComponent(name)}`);
      showProject(d);
      showProblems([], []);
      status(`Opened ${d.meta.title || name}.`, 'ok');
    } catch (e) { status(e.message, 'bad'); }
  }

  function showProject(d, keepHistory) {
    S.name = d.name; S.data = d; S.video = clone(d.video || {}); S.meta = clone(d.meta || {}); S.readOnly = d.readOnly || null;
    S.choices = clone(d.choices || {});
    if (!keepHistory) { S.hist = []; S.hi = -1; S.layoutVariant = {}; }
    S.saveGen++;
    setDirty(false);
    $('start').hidden = true;
    $('editor').hidden = false;
    $('side').hidden = false;
    $('open-video').value = d.name;
    $('editor-h').textContent = d.meta.title || d.name;
    $('editor-file').textContent = `File: ${d.file}`;
    document.title = `${d.meta.title || d.name} — Reely Studio`;
    const ban = $('banner');
    if (S.readOnly) {
      ban.hidden = false; ban.className = 'banner'; ban.setAttribute('role', 'alert');
      ban.replaceChildren(el('strong', { text: 'Read-only. ' }), S.readOnly);
      $('source').hidden = !d.source; $('source').textContent = d.source || '';
    } else { ban.hidden = true; $('source').hidden = true; }
    fillVideoForm();
    renderScenes();
    showNarration();
    showFiles(d.outputs);
    for (const b of document.querySelectorAll('#side [data-job]')) b.disabled = false;
    $('save').disabled = !!S.readOnly;
    $('add-scene').disabled = !!S.readOnly;
    $('player-box').hidden = true; $('player-box').replaceChildren();
    for (const id of ['make-existing', 'variants-open', 'autosave']) $(id).disabled = !!S.readOnly;
    if (!keepHistory) { $('variants').hidden = true; pushHistory(true); }
    historyButtons();
    showPipeline(d.pipeline || null);
  }
  function showNarration() {
    const n = S.data.narration;
    if (!n || S.readOnly) return;
    const ban = $('banner');
    if (n.state === 'estimate') {
      ban.hidden = false; ban.className = 'banner info'; ban.setAttribute('role', 'status');
      ban.replaceChildren(el('strong', { text: 'Draft timing. ' }), 'The scenes are timed at a reading pace and there is no voice yet. When the words are right, press Narrate.');
    } else if (n.state === 'voice' && !n.fresh) {
      ban.hidden = false; ban.className = 'banner'; ban.setAttribute('role', 'alert');
      ban.replaceChildren(el('strong', { text: 'The narration is out of date. ' }), 'A scene says something the recorded voice does not: press Narrate to record it again.');
    } else if (n.state === 'none' || n.state === 'missing') {
      ban.hidden = false; ban.className = 'banner info'; ban.setAttribute('role', 'status');
      ban.replaceChildren(el('strong', { text: 'No narration yet. ' }), 'Press Narrate to give the video its voice and its timing.');
    } else ban.hidden = true;
  }

  // ── the whole video's form ──────────────────────────────────────────────
  function options(sel, items, value) {
    sel.replaceChildren(...items.map(([v, t]) => el('option', { value: v, text: t })));
    if (value != null && ![...sel.options].some(o => o.value === value)) sel.append(el('option', { value, text: `${value} (as written in the file)` }));
    sel.value = value == null ? '' : value;
  }
  function fillVideoForm() {
    const m = S.meta, c = S.cat;
    $('v-title').value = m.title || '';
    options($('v-style'), c.styles.map(s => [s.name, s.gpu ? `${s.name} (3D — slow to render)` : s.name]), m.style || 'flat');
    options($('v-palette'), [['', 'The style\'s own colours'], ...c.palettes.map(p => [p.name, `${p.name} — ${p.about}`])], m.palette || '');
    const mu = parseKV(m.music);
    options($('v-mood'), c.moods.map(x => [x, x]), mu.mood || 'wonder');
    $('v-tempo').value = mu.tempo || '';
    options($('v-key'), [['', 'automatic'], ...c.keys.map(k => [k, k])], mu.key || '');
    $('v-arp').value = mu.arp === 'off' ? 'off' : 'on';
    $('v-sub').value = mu.sub === 'off' ? 'off' : 'on';
    options($('v-deliver'), [['', 'Not set (the 16 MB WhatsApp budget)'], ['whatsapp', 'WhatsApp (16 MB)'], ['tiktok', 'TikTok'], ['reels', 'Instagram Reels'], ['shorts', 'YouTube Shorts']], m.deliver || '');
    $('music-file').hidden = !mu.file;
    $('music-file').textContent = mu.file ? `The music is the file ${mu.file}: mood still picks the sound effects; tempo and key do not apply.` : '';
    const ch = S.choices || {};
    options($('v-aspect'), c.aspects.map(a => [a, { '9:16': '9:16 — tall (phones)', '16:9': '16:9 — wide (YouTube)', '1:1': '1:1 — square (a feed)' }[a] || a]), ch.aspect || '9:16');
    $('v-loop').value = ch.loop ? 'on' : '';
    $('v-arrange').value = ch.arrange ? 'on' : '';
    options($('v-sfx'), c.sfx.map(x => [x.value, x.about]), ch.sfx || '');
    options($('v-captions'), c.captions.map(x => [x.value, x.about]), ch.captions || '');
    styleHint(); paletteHint();
    for (const e of document.querySelectorAll('#video-form input, #video-form select')) e.disabled = !!S.readOnly;
    $('v-arrange').disabled = !!S.readOnly || !!mu.file;
    fillSwitches();
    fillCurve();
  }
  // video keys the form switches on and off (next to `scenes`): a value the file writes in another way is kept, shown as written
  const VIDEO_SWITCHES = [
    { id: 'v-form', on: 'auto', get: v => v.music && typeof v.music === 'object' ? v.music.form : undefined,
      put: (v, on) => { const m = v.music && typeof v.music === 'object' && !isCode(v.music) ? v.music : {}; if (on) m.form = 'auto'; else delete m.form; if (Object.keys(m).length) v.music = m; else delete v.music; } },
    { id: 'v-follow', on: true, get: v => v.voicescore && typeof v.voicescore === 'object' ? v.voicescore.follow : undefined,
      put: (v, on) => { const m = v.voicescore && typeof v.voicescore === 'object' && !isCode(v.voicescore) ? v.voicescore : {}; if (on) m.follow = true; else delete m.follow; if (Object.keys(m).length) v.voicescore = m; else delete v.voicescore; } },
    { id: 'v-foley', on: 'auto', get: v => v.foley, put: (v, on) => { if (on) v.foley = 'auto'; else delete v.foley; } },
  ];
  const TENSION_ARCS = [['rise-break-release', 'rise, break, release'], ['slow-burn', 'slow burn'], ['pulse', 'pulse: three waves'], ['hook-hold', 'hook and hold'],
    ['crescendo', 'crescendo'], ['decay', 'decay'], ['steady', 'steady']];
  const lanesOf = v => (v.mix && typeof v.mix === 'object' && !isCode(v.mix) && v.mix.lanes && typeof v.mix.lanes === 'object' ? v.mix.lanes : null);
  function fillCurve() {
    const t = S.video.tension, known = TENSION_ARCS.some(a => a[0] === t);
    const own = t !== undefined && !known;
    options($('v-tension'), [['', 'none'], ...TENSION_ARCS].concat(own ? [['file', 'as written in the file (points)']] : []), own ? 'file' : t || '');
    $('v-tension').disabled = !!S.readOnly || own;
    const ln = lanesOf(S.video), has = !!(ln && (ln.music !== undefined || ln.master !== undefined));
    const coded = S.video.mix !== undefined && !lanesOf(S.video) && isCode(S.video.mix);
    options($('v-lanes'), [['', 'none (Perfect writes them from the curve)']].concat(has ? [['keep', `written: ${['music', 'master'].filter(k => ln[k] !== undefined).join(' and ')}`]] : []), has ? 'keep' : '');
    $('v-lanes').disabled = !!S.readOnly || coded || !has;
  }
  function readCurve() {
    const t = $('v-tension').value;
    if (t !== 'file') { if (t) S.video.tension = t; else delete S.video.tension; }
    const ln = lanesOf(S.video);
    if ($('v-lanes').value === '' && ln) {
      delete ln.music; delete ln.master;
      if (!Object.keys(ln).length) delete S.video.mix.lanes;
      if (!Object.keys(S.video.mix).length) delete S.video.mix;
    }
  }
  function fillSwitches() {
    for (const w of VIDEO_SWITCHES) {
      const cur = w.get(S.video), sel = $(w.id);
      const authored = cur !== undefined && cur !== false && cur !== w.on;
      options(sel, [['', 'off'], ['on', 'on']].concat(authored ? [['file', 'as written in the file']] : []), authored ? 'file' : cur === w.on ? 'on' : '');
      sel.disabled = !!S.readOnly || authored;
    }
  }
  function readSwitches() {
    for (const w of VIDEO_SWITCHES) { const v = $(w.id).value; if (v !== 'file') w.put(S.video, v === 'on'); }
  }
  function styleHint() {
    const s = S.cat.styles.find(x => x.name === $('v-style').value);
    $('v-style-hint').textContent = s ? s.look + (s.aspects.length > 1 ? '' : ' Draws the tall 9:16 frame only.') : '';
    const img = $('v-style-thumb');
    img.hidden = !(s && s.thumb);
    if (s && s.thumb) img.src = `/api/thumb/style/${encodeURIComponent(s.name)}.png`;
  }
  function paletteHint() {
    const p = S.cat.palettes.find(x => x.name === $('v-palette').value);
    $('v-palette-hint').textContent = p ? `Colours: ${p.about}` : 'The style decides the colours.';
  }
  function readVideoForm() {
    const m = S.meta;
    m.title = $('v-title').value.trim();
    m.style = $('v-style').value;
    m.palette = $('v-palette').value || null;
    const mu = parseKV(m.music);
    mu.mood = $('v-mood').value;
    const tempo = $('v-tempo').value.trim();
    if (tempo) mu.tempo = String(Math.round(+tempo)); else delete mu.tempo;
    if ($('v-key').value) mu.key = $('v-key').value; else delete mu.key;
    mu.arp = $('v-arp').value; mu.sub = $('v-sub').value;
    m.music = kvText(mu);
    m.deliver = $('v-deliver').value || null;
    S.choices = Object.assign({}, S.choices, { aspect: $('v-aspect').value || '9:16', loop: $('v-loop').value === 'on', arrange: $('v-arrange').value === 'on', sfx: $('v-sfx').value, captions: $('v-captions').value });
    readSwitches();
    readCurve();
  }

  // ── the scene cards ─────────────────────────────────────────────────────
  function renderScenes(focusIndex) {
    const list = $('scenes');
    list.replaceChildren();
    const scenes = (S.video.scenes || []);
    scenes.forEach((sc, i) => list.append(sceneCard(sc, i, scenes.length)));
    if (focusIndex != null) {
      const h = $(`scene-${focusIndex + 1}-h`);
      if (h) { h.focus(); h.scrollIntoView({ block: 'start', behavior: reduced() ? 'auto' : 'smooth' }); }
    }
  }
  function field(id, label, input, hint) {
    const kids = [el('label', { for: id, text: label }), input];
    if (hint) { input.setAttribute('aria-describedby', `${id}-hint`); kids.push(el('p', { class: 'hint', id: `${id}-hint`, text: hint })); }
    return el('div', { class: 'field' }, kids);
  }
  function codeField(id, label, v) {
    return field(id, label, el('input', { id, type: 'text', value: codeText(v), disabled: true }), 'Written as code in the file: the studio keeps it as it is.');
  }
  function changed() { S.rev++; setDirty(true); queueHistory(); queueAutosave(); }

  function sceneCard(sc, i, n) {
    const ro = !!S.readOnly || !sc || typeof sc !== 'object' || isCode(sc);
    const p = `s${i + 1}`;
    const titleOf = () => { const t = sc && sc.title; return typeof t === 'string' ? t : t && typeof t === 'object' && typeof t.text === 'string' ? t.text : ''; };
    const head = el('h4', { id: `scene-${i + 1}-h`, tabindex: '-1' }, `Scene ${i + 1}`, titleOf() ? `: ${titleOf().replace(/\*/g, '')}` : '');
    const tools = el('div', { class: 'card-tools', role: 'group', 'aria-label': `Scene ${i + 1} tools` },
      el('button', { type: 'button', class: 'small', id: `${p}-frame`, text: 'Preview a frame', on: { click: () => previewFrame(i) } }),
      el('button', { type: 'button', class: 'small', id: `${p}-relayout`, text: 'Another layout', disabled: ro, 'aria-label': `Another layout for scene ${i + 1}`, on: { click: () => relayout(i) } }),
      el('button', { type: 'button', class: 'small', text: 'Move up', disabled: ro || i === 0, 'aria-label': `Move scene ${i + 1} up`, on: { click: () => moveScene(i, -1) } }),
      el('button', { type: 'button', class: 'small', text: 'Move down', disabled: ro || i === n - 1, 'aria-label': `Move scene ${i + 1} down`, on: { click: () => moveScene(i, 1) } }),
      el('button', { type: 'button', class: 'small danger', text: 'Remove', disabled: ro || n <= 1, 'aria-label': `Remove scene ${i + 1}`, on: { click: () => removeScene(i) } }));
    const card = el('li', { class: 'card' }, el('article', { 'aria-labelledby': `scene-${i + 1}-h` },
      el('div', { class: 'card-head' }, head, tools)));
    const art = card.firstChild;
    const note = (S.data.notes || [])[sc && sc.$orig != null ? sc.$orig : -1];
    if (note) art.append(el('p', { class: 'note' }, el('span', { class: 'visually-hidden', text: 'Director’s note: ' }), note));
    if (!sc || typeof sc !== 'object' || isCode(sc)) {
      art.append(el('p', { class: 'coded', text: 'This scene is written as code in the file: the studio keeps it as it is.' }));
      return card;
    }
    const fields = el('div', { class: 'card-fields' });

    // title
    const t = sc.title;
    if (isCode(t)) fields.append(codeField(`${p}-title`, 'Title on screen', t));
    else {
      const inp = el('input', { id: `${p}-title`, type: 'text', value: titleOf(), maxlength: 120, disabled: ro,
        on: { input: e => { const v = e.target.value; if (sc.title && typeof sc.title === 'object') sc.title.text = v; else sc.title = v; head.textContent = `Scene ${i + 1}${v ? ': ' + v.replace(/\*/g, '') : ''}`; changed(); } } });
      fields.append(field(`${p}-title`, 'Title on screen', inp, '3 to 6 words. *Stars* emphasise a word; leave it empty for no title.'));
    }
    // say
    if (isCode(sc.say)) fields.append(codeField(`${p}-say`, 'What the narrator says', sc.say));
    else {
      const cnt = el('span', { class: 'counter', id: `${p}-say-count` });
      const upd = v => { const w = words(v); cnt.textContent = `${w} word${w === 1 ? '' : 's'}, about ${Math.max(1, Math.round(w / 2.6))} s`; };
      const ta = el('textarea', { id: `${p}-say`, rows: 3, disabled: ro, 'aria-describedby': `${p}-say-hint ${p}-say-count`,
        on: { input: e => { const v = e.target.value; if (v.trim()) sc.say = v; else delete sc.say; upd(v); changed(); } } });
      ta.value = sc.say || '';
      upd(ta.value);
      fields.append(el('div', { class: 'field' }, el('label', { for: `${p}-say`, text: 'What the narrator says' }), ta,
        el('p', { class: 'hint', id: `${p}-say-hint`, text: 'One or two sentences. The scene lasts as long as this takes to say.' }), cnt));
    }
    // background
    if (isCode(sc.bg)) fields.append(codeField(`${p}-bg`, 'Background mood', sc.bg));
    else {
      const sel = el('select', { id: `${p}-bg`, disabled: ro, on: { change: e => { sc.bg = e.target.value || undefined; if (!sc.bg) delete sc.bg; changed(); } } });
      options(sel, [['', 'the style\'s default'], ...S.cat.bg.map(b => [b, b])], sc.bg || '');
      fields.append(field(`${p}-bg`, 'Background mood', sel));
    }
    // this scene's tension: a point of the video's curve in its middle
    if (isCode(sc.tension)) fields.append(codeField(`${p}-tension`, 'Tension here', sc.tension));
    else {
      const inp = el('input', { id: `${p}-tension`, type: 'number', min: 0, max: 1, step: 0.05, value: sc.tension == null ? '' : String(sc.tension), disabled: ro,
        on: { input: e => { const v = e.target.value.trim(); if (v === '' || !isFinite(+v)) delete sc.tension; else sc.tension = Math.min(1, Math.max(0, +v)); changed(); } } });
      fields.append(field(`${p}-tension`, 'Tension here', inp, '0 calm … 1 the peak. Empty: the video\'s tension curve decides. It drives the music, the camera\'s energy and the cut.'));
    }
    // a realistic shot
    if (sc.shot !== undefined || (S.meta.style || '') === 'realistic') fields.append(shotEditor(sc, p, ro));
    // the block
    fields.append(blockEditor(sc, p, ro, i));
    // how the camera moves and the cut into the scene
    fields.append(motionEditor(sc, p, ro, i));

    // the frame
    const fig = el('figure', { class: 'frame', id: `${p}-figure` });
    showFrame(fig, i, sc);
    art.append(el('div', { class: 'card-body' }, fields, fig));
    return card;
  }

  function showFrame(fig, i, sc) {
    const have = S.data.outputs && S.data.outputs.frames && S.data.outputs.frames.includes(i + 1);
    const title = (sc && typeof sc.title === 'string' ? sc.title : sc && sc.title && sc.title.text) || '';
    if (have) {
      const stamp = S.frameStamp[i + 1] || S.data.sha.slice(0, 8);
      fig.replaceChildren(el('img', { src: `/api/projects/${encodeURIComponent(S.name)}/frame/${i + 1}.png?v=${stamp}`, width: 180, height: 320,
        alt: `A frame of scene ${i + 1}${title ? ' — ' + title.replace(/\*/g, '') : ''}` + (sc && typeof sc.say === 'string' ? `. The narrator says: ${sc.say}` : '') }),
      el('figcaption', { text: `Scene ${i + 1}, 60 % in (from the last preview)` }));
    } else fig.replaceChildren(el('div', { class: 'empty', text: 'No frame yet — press Preview a frame' }));
  }

  function shotEditor(sc, p, ro) {
    const box = el('fieldset', { class: 'subfields' }, el('legend', { text: 'Realistic shot (what the camera sees)' }));
    if (sc.shot !== undefined && typeof sc.shot !== 'string') {
      box.append(el('p', { class: 'coded', text: 'This shot is written as data in the file (positions, several subjects or a focus track): the studio keeps it as it is.' }));
      return box;
    }
    const inp = el('input', { id: `${p}-shot`, type: 'text', value: sc.shot || '', disabled: ro, 'aria-describedby': `${p}-shot-hint`,
      on: { input: e => { const v = e.target.value; if (v.trim()) sc.shot = v; else delete sc.shot; changed(); } } });
    box.append(el('div', { class: 'field' }, el('label', { for: `${p}-shot`, text: 'The shot in words' }), inp,
      el('p', { class: 'hint', id: `${p}-shot-hint`, text: 'For example: penguin on snow at dawn, snow falling, slow push-in, close. Add words from the list below.' })));
    const sel = el('select', { id: `${p}-shot-word`, disabled: ro });
    sel.append(el('option', { value: '', text: 'Choose a word…' }));
    for (const [g, label] of SHOT_GROUPS) {
      const words = (S.cat.real && S.cat.real[g]) || [];
      if (!words.length) continue;
      const og = el('optgroup', { label });
      const about = (S.cat.realAbout || {})[g] || {};
      for (const w of words) og.append(el('option', { value: shotPhrase(g, w), text: about[w] ? `${w} — ${about[w]}`.slice(0, 90) : w }));
      sel.append(og);
    }
    const acts = el('optgroup', { label: 'What happens (write the word for @word)' });
    for (const a of SHOT_ACTIONS) acts.append(el('option', { value: a, text: a }));
    sel.append(acts);
    const add = el('button', { type: 'button', class: 'small', id: `${p}-shot-add`, text: 'Add to the shot', disabled: ro, on: { click: () => {
      if (!sel.value) { sel.focus(); return; }
      const cur = inp.value.trim();
      inp.value = cur ? `${cur.replace(/,\s*$/, '')}, ${sel.value}` : sel.value;
      sc.shot = inp.value; changed(); say(`Added ${sel.value} to the shot.`); sel.value = ''; inp.focus();
    } } });
    box.append(el('div', { class: 'shot-add' }, field(`${p}-shot-word`, 'Words a shot knows', sel), add));
    return box;
  }

  function blockEditor(sc, p, ro, i) {
    const box = el('fieldset', { class: 'subfields' }, el('legend', { text: 'What the scene shows' }));
    if (sc.blocks !== undefined) {
      box.append(el('p', { class: 'coded', text: `This scene shows ${Array.isArray(sc.blocks) ? sc.blocks.length : 'several'} blocks (blocks: […]): the studio keeps them as they are.` }));
      return box;
    }
    const b = sc.block;
    if (b !== undefined && (typeof b !== 'object' || isCode(b) || Array.isArray(b))) {
      box.append(el('p', { class: 'coded', text: 'This block is written as code in the file: the studio keeps it as it is.' }));
      return box;
    }
    const type = b && b.type;
    const sel = el('select', { id: `${p}-block`, disabled: ro, 'aria-describedby': `${p}-block-hint`, on: { change: e => {
      const v = e.target.value;
      if (!v) delete sc.block;
      else if (v !== (sc.block && sc.block.type)) {
        const def = (S.cat.blocks.find(x => x.name === v) || {}).default || { type: v };
        sc.block = clone(def);
      }
      changed();
      const fresh = blockEditor(sc, p, ro, i);
      box.replaceWith(fresh);
      const s2 = fresh.querySelector('select');
      if (s2) s2.focus();
    } } });
    options(sel, [['', 'Nothing (only the title and the background)'], ...S.cat.blocks.map(x => [x.name, `${BLOCK_NAMES[x.name] || x.name} (${x.name})`])], type || '');
    const about = (S.cat.blocks.find(x => x.name === type) || {}).about || '';
    box.append(field(`${p}-block`, 'Block', sel, about || 'A block is a ready-made picture: a figure, a comparison, steps, a number, a chart…'));
    if (!b) return box;
    const grid = el('div', { class: 'grid' });
    for (const f of BLOCK_FIELDS[type] || []) grid.append(blockField(b, f, `${p}-b-${f.k.replace(/\W/g, '-')}`, ro));
    grid.append(...timingFields(b, p, ro));
    box.append(grid);
    return box;
  }

  // when the block is there: its entrance starts at the time (at) or has ended by it (land: arrived as the word is said)
  function timingFields(b, p, ro) {
    const key = () => (b.land !== undefined ? 'land' : 'at');
    const cur = b[key()];
    if (isCode(cur)) return [codeField(`${p}-b-at`, 'Appears at', cur)];
    const when = el('select', { id: `${p}-b-when`, disabled: ro, on: { change: e => {
      const v = b[key()];
      delete b.at; delete b.land;
      if (v !== undefined) b[e.target.value] = v;
      changed();
    } } });
    options(when, [['at', 'starts to appear at'], ['land', 'has arrived by']], key());
    const inp = el('input', { id: `${p}-b-at`, type: 'text', value: cur == null ? '' : String(cur), disabled: ro, on: { input: e => {
      const v = e.target.value.trim();
      delete b.at; delete b.land;
      if (v !== '') b[when.value] = isFinite(+v) ? +v : v;
      changed();
    } } });
    return [field(`${p}-b-when`, 'Timing', when, 'Has arrived by: the entrance ends on the word, so it is there as it is said.'),
      field(`${p}-b-at`, 'Time (seconds or @word)', inp, 'Leave empty for the default. @word: when the narrator says that word.')];
  }

  function blockField(b, f, id, ro, hintText) {
    const cur = getPath(b, f.k);
    const label = f.label || f.k;
    if (isCode(cur)) return codeField(id, label, cur);
    const set = v => { setPath(b, f.k, v); changed(); };
    if (f.type === 'object') {
      const sel = el('select', { id, disabled: ro, on: { change: e => set(e.target.value || undefined) } });
      options(sel, [['', '(none)'], ...S.cat.objects.map(o => [o.name, `${o.name} — ${o.about}`.slice(0, 70)])], cur == null ? '' : String(cur));
      return field(id, label, sel, hintText);
    }
    if (f.type === 'choice') {
      const sel = el('select', { id, disabled: ro, on: { change: e => set(e.target.value || undefined) } });
      options(sel, f.choices.map(c => [c, c || 'default']), cur == null ? '' : String(cur));
      return field(id, label, sel, hintText);
    }
    if (f.type === 'number') {
      const inp = el('input', { id, type: 'number', step: 'any', value: cur == null ? '' : String(cur), disabled: ro,
        on: { input: e => { const v = e.target.value.trim(); set(v === '' ? undefined : (isFinite(+v) ? +v : v)); } } });
      return field(id, label, inp, hintText);
    }
    if (f.type === 'lines' || f.type === 'pairs') {
      const list = Array.isArray(cur) ? cur : [];
      if (list.some(x => !x || typeof x !== 'object' || isCode(x) || (f.type === 'lines' && isCode(x[f.item])) || (f.type === 'pairs' && (isCode(x[f.a]) || isCode(x[f.b]))))) {
        return el('div', { class: 'field wide' }, el('p', { class: 'coded', text: `${label}: written as code in the file — the studio keeps it as it is.` }));
      }
      const text = list.map(x => f.type === 'lines' ? (x[f.item] == null ? '' : String(x[f.item])) : `${x[f.a] == null ? '' : x[f.a]} | ${x[f.b] == null ? '' : x[f.b]}`).join('\n');
      const ta = el('textarea', { id, rows: Math.max(3, list.length + 1), disabled: ro, on: { input: e => {
        const lines = e.target.value.split('\n').map(s => s.trim()).filter(Boolean);
        const old = Array.isArray(getPath(b, f.k)) ? getPath(b, f.k) : [];
        const next = lines.map((ln, k) => {
          const item = old[k] && typeof old[k] === 'object' ? clone(old[k]) : {};   // an item keeps its other keys (at, object, colour) by position
          if (f.type === 'lines') item[f.item] = ln;
          else {
            const [a, ...rest] = ln.split('|');
            item[f.a] = a.trim();
            const bv = rest.join('|').trim();
            if (bv === '') delete item[f.b]; else item[f.b] = f.number && isFinite(+bv) ? +bv : bv;
          }
          return item;
        });
        setPath(b, f.k, next); changed();
      } } });
      ta.value = text;
      const w = field(id, label, ta, hintText);
      w.classList.add('wide');
      return w;
    }
    const inp = el('input', { id, type: 'text', value: cur == null ? '' : String(cur), disabled: ro, on: { input: e => set(e.target.value === '' ? undefined : e.target.value) } });
    return field(id, label, inp, hintText);
  }

  function moveScene(i, d) {
    const sc = S.video.scenes;
    const j = i + d;
    if (j < 0 || j >= sc.length) return;
    [sc[i], sc[j]] = [sc[j], sc[i]];
    changed();
    renderScenes(j);
    say(`Scene moved to position ${j + 1}.`);
  }
  function removeScene(i) {
    if (!confirm(`Remove scene ${i + 1}? (Nothing is lost until you Save.)`)) return;
    S.video.scenes.splice(i, 1);
    changed();
    renderScenes(Math.min(i, S.video.scenes.length - 1));
    say(`Scene ${i + 1} removed.`);
  }
  function addScene() {
    const n = S.video.scenes.length + 1;
    S.video.scenes.push({ bg: 'day', title: `Scene ${n} *title*`, say: `Write what the narrator says in scene ${n} here.`, block: { type: 'figure', object: 'star', label: 'the takeaway' } });
    changed();
    renderScenes(n - 1);
    say(`Scene ${n} added.`);
  }

  // ── saving ──────────────────────────────────────────────────────────────
  function changedChoices() {
    const was = S.data.choices || {}, out = {};
    for (const k of ['aspect', 'loop', 'arrange', 'sfx', 'captions']) if (S.choices[k] !== undefined && S.choices[k] !== was[k]) out[k] = S.choices[k];
    return Object.keys(out).length ? out : undefined;
  }
  // light: the autosave — the file is written and built, the cards stay as they are (the cursor is in one of them)
  async function save(quiet, light) {
    if (!S.name || S.readOnly) return true;
    if (S.saving) {  // a save asked for while the autosave runs: it waits for it, then saves what is there now
      if (light) return false;
      await S.saveRun;
      return save(quiet, light);
    }
    readVideoForm();
    if (!S.meta.title) { if (!light) { $('v-title').focus(); status('The video needs a title.', 'bad'); } return false; }
    if (!light) status('Saving and building…', 'run');
    S.saving = true;
    let done; S.saveRun = new Promise(r => { done = r; });
    clearTimeout(S.autoTimer);
    $('save').disabled = true;
    const rev = S.rev, choices = changedChoices();
    try {
      const d = await api(`/api/projects/${encodeURIComponent(S.name)}`, { sha: S.data.sha, meta: S.meta, video: S.video, choices });
      if ((light && !(d.repaired || []).length) || rev !== S.rev) {
        S.data = d; S.saveGen++;
        (S.video.scenes || []).forEach((sc, k) => { if (sc && typeof sc === 'object' && !isCode(sc)) sc.$orig = k; });
        if (rev === S.rev) {
          for (const k of Object.keys(S.video)) if (k !== 'scenes' && !(k in d.video)) delete S.video[k];
          for (const k of Object.keys(d.video)) if (k !== 'scenes') S.video[k] = d.video[k];
          S.meta = clone(d.meta); S.choices = clone(d.choices || {});
          setDirty(false);
          $('dirty').textContent = d.problems.length ? '' : 'Saved as you go.';
        }
        showNarration(); showFiles(d.outputs);
      } else {
        const focusId = document.activeElement && document.activeElement.id;
        showProject(d, true);
        if (focusId && $(focusId)) $(focusId).focus();
      }
      showProblems(d.problems, d.warnings);
      if (d.problems.length) status(`Saved, but the video does not build: ${d.problems.length} problem${d.problems.length > 1 ? 's' : ''} (see Problems).`, 'bad');
      else if ((d.repaired || []).length) status(`Saved. A card's sentence changed, so its picture is now timed on the new words (${d.repaired.slice(0, 2).join('; ')}${d.repaired.length > 2 ? '…' : ''}).`, 'ok');
      else if (!quiet) status(d.saved ? `Saved${d.retimed ? ' and timed again' : ''}. The video builds.` : 'Nothing to save: the file is unchanged. The video builds.', 'ok');
      if (!light) await refreshList();
      return !d.problems.length;
    } catch (e) {
      status(e.message, 'bad');
      if (e.data && e.data.conflict) showProblems([e.message], []);
      return false;
    } finally { S.saving = false; done(); $('save').disabled = !!S.readOnly; if (S.dirty) queueAutosave(); }
  }

  // ── undo, redo, saving as you go ────────────────────────────────────────
  function snapshot() { readVideoForm(); return JSON.stringify({ meta: S.meta, video: S.video, choices: S.choices }); }
  function pushHistory(first) {
    clearTimeout(S.histTimer); S.histTimer = null;
    if (!S.name || S.readOnly || !S.video) return;
    const snap = snapshot();
    if (S.hi >= 0 && S.hist[S.hi].snap === snap) return;
    S.hist = S.hist.slice(0, S.hi + 1);
    S.hist.push({ snap, gen: S.saveGen });
    if (S.hist.length > 80) S.hist.shift();
    S.hi = S.hist.length - 1;
    if (!first) historyButtons();
  }
  function queueHistory() { clearTimeout(S.histTimer); S.histTimer = setTimeout(() => pushHistory(), 500); }
  function historyButtons() { $('undo').disabled = !!S.readOnly || S.hi <= 0; $('redo').disabled = !!S.readOnly || S.hi >= S.hist.length - 1; }
  function travel(d) {
    if (S.readOnly || !S.name) return;
    if (S.histTimer) pushHistory();
    const j = S.hi + d;
    if (j < 0 || j >= S.hist.length) { say(d < 0 ? 'Nothing to undo.' : 'Nothing to redo.'); return; }
    S.hi = j;
    const h = S.hist[j], o = JSON.parse(h.snap);
    S.meta = o.meta; S.video = o.video; S.choices = o.choices;
    if (h.gen !== S.saveGen) for (const sc of S.video.scenes || []) if (sc && typeof sc === 'object') delete sc.$orig;   // the file moved on since: scenes are matched by place
    fillVideoForm(); renderScenes();
    S.rev++; setDirty(true); queueAutosave(); historyButtons();
    say(d < 0 ? 'Undone.' : 'Redone.');
    $(d < 0 ? 'undo' : 'redo').focus();
  }
  function queueAutosave() {
    clearTimeout(S.autoTimer);
    if (!$('autosave').checked || S.readOnly) return;
    S.autoTimer = setTimeout(() => { if (S.dirty && !S.saving && S.name) save(true, true); }, 4000);
  }

  function showProblems(probs, warns) {
    const ul = $('problems');
    ul.replaceChildren();
    for (const p of probs || []) ul.append(el('li', { class: 'bad', text: p }));
    for (const w of warns || []) ul.append(el('li', { class: 'warn', text: w.replace(/^!\s*/, '') }));
    if (!ul.children.length) ul.append(el('li', { text: 'None found.' }));
  }

  // ── jobs ────────────────────────────────────────────────────────────────
  function status(msg, kind) {
    const box = $('side').hidden ? $('start-status') : $('status');
    (box === $('status') ? $('start-status') : $('status')).textContent = '';
    const label = { run: 'Working: ', ok: 'Done: ', bad: 'Problem: ' }[kind] || '';
    box.replaceChildren(kind === 'run' ? el('span', { class: 'spinner', 'aria-hidden': 'true' }) : '',
      label ? el('span', { class: `state ${kind === 'ok' ? 'ok-text' : kind === 'bad' ? 'bad-text' : ''}`, text: label }) : '', msg);
  }
  async function runJob(kind, opts) {
    if (!S.name) return;
    if (S.dirty && !(await save(true))) { status('Fix the problems first: the job runs on the saved file.', 'bad'); return; }
    const options = Object.assign({}, opts);
    if (kind === 'narrate') {
      const eng = $('o-engine').value;
      if (eng === 'estimate') options.estimate = true; else options.engine = eng;
    }
    if (kind === 'perfect' && $('o-score').value) options.score = +$('o-score').value;
    if (kind === 'render') { options.proxy = $('o-proxy').checked; if ($('o-draft').checked) options.quality = 'draft'; }
    if (kind === 'encode' && $('o-to').value) options.to = $('o-to').value;
    try {
      const j = await api('/api/jobs', { project: S.name, kind, options });
      follow(j);
    } catch (e) { status(e.message, 'bad'); }
  }
  function follow(j) {
    S.job = j.id;
    const log = $('log');
    log.textContent = `$ ${j.command}\n`;
    status(`${j.label} — ${j.status === 'queued' ? 'waiting for the job before it' : 'running'}…`, 'run');
    refreshJobs();
    if (S.source) S.source.close();
    const es = new EventSource(`/api/jobs/${j.id}/events`);
    S.source = es;
    es.onmessage = ev => {
      const { line } = JSON.parse(ev.data);
      if (S.job !== j.id) return;
      const atEnd = log.scrollTop + log.clientHeight >= log.scrollHeight - 8;
      log.textContent += line + '\n';
      if (atEnd) log.scrollTop = log.scrollHeight;
    };
    es.addEventListener('status', ev => { const s = JSON.parse(ev.data).status; if (s === 'running' && S.job === j.id) status(`${j.label} — running…`, 'run'); });
    es.addEventListener('end', ev => { es.close(); S.source = null; finished(JSON.parse(ev.data)); });
    es.onerror = () => { es.close(); S.source = null; setTimeout(() => poll(j.id), 1000); };
  }
  async function poll(id) {
    try {
      const v = await api(`/api/jobs/${id}?wait=1&since=0`);
      if (['queued', 'running', 'cancelling'].includes(v.status)) return setTimeout(() => poll(id), 1500);
      $('log').textContent = `$ ${v.command}\n` + v.lines.join('\n') + '\n';
      finished(v);
    } catch (e) { status(e.message, 'bad'); }
  }
  async function finished(v) {
    const ok = v.status === 'ok';
    const what = { narrate: ok ? 'The narration is recorded and the scenes are timed.' : '', check: ok ? 'No layout problem.' : 'The check found problems (see the log).',
      judge: ok ? 'The video clears the bar.' : 'The video is below the bar (see the log).',
      perfect: ok ? 'The video clears the bar (the edits are in the file).' : 'Perfect made what safe edits it could; the log says what is left.', render: ok ? 'The video file is recorded.' : '',
      encode: ok ? 'The delivery file is ready (see Files).' : '', preview: ok ? 'The frame is ready.' : '' }[v.kind] || '';
    status(`${v.label} ${ok ? 'finished' : v.status === 'cancelled' ? 'was cancelled' : `failed (exit ${v.code})`}${v.seconds ? ` in ${v.seconds} s` : ''}. ${what}`, ok ? 'ok' : 'bad');
    if (v.kind === 'check' || v.kind === 'judge' || v.kind === 'perfect') {
      const lines = ($('log').textContent || '').split('\n').filter(l => /^\s*✗/.test(l)).map(l => l.trim().replace(/^✗\s*/, ''));
      showProblems(lines.slice(0, 40), []);
    }
    refreshJobs();
    if (v.project === S.name) {
      try {
        const d = await api(`/api/projects/${encodeURIComponent(S.name)}`);
        if (v.kind === 'preview' && ok) { const n = +((v.label.match(/\d+/) || [])[0]); S.frameStamp[n] = Date.now(); }
        S.data.outputs = d.outputs; S.data.narration = d.narration;
        if (!S.dirty && d.sha !== S.data.sha) showProject(d);
        else { showFiles(d.outputs); showNarration(); refreshFrames(); }
      } catch (e) { /* the status line already says what happened */ }
    }
  }
  function refreshFrames() {
    (S.video.scenes || []).forEach((sc, i) => { const fig = $(`s${i + 1}-figure`); if (fig) showFrame(fig, i, sc); });
  }
  async function refreshJobs() {
    try {
      const r = await api('/api/jobs');
      const ul = $('jobs');
      ul.replaceChildren();
      for (const j of r.jobs.slice(0, 8)) {
        const word = { queued: 'waiting', running: 'running', ok: 'finished ✓', failed: `failed ✗ (exit ${j.code})`, cancelled: 'cancelled', cancelling: 'stopping' }[j.status] || j.status;
        const li = el('li', {}, el('strong', { text: `${j.label}` }), ` — ${j.project}: ${word}`);
        if (['queued', 'running'].includes(j.status)) li.append(' ', el('button', { type: 'button', class: 'small', text: 'Stop', 'aria-label': `Stop ${j.label}`, on: { click: () => api(`/api/jobs/${j.id}/cancel`, {}).then(refreshJobs) } }));
        else li.append(' ', el('button', { type: 'button', class: 'small', text: 'Show log', 'aria-label': `Show the log of ${j.label}`, on: { click: async () => {
          const v = await api(`/api/jobs/${j.id}`); S.job = v.id; $('log').textContent = `$ ${v.command}\n` + v.lines.join('\n') + '\n'; $('log-box').open = true; $('log').focus();
        } } }));
        ul.append(li);
      }
      if (!ul.children.length) ul.append(el('li', { text: 'No job yet.' }));
    } catch (e) { /* offline */ }
  }
  async function previewFrame(i) {
    await runJob('preview', { scene: i + 1 });
  }

  // ── watching ────────────────────────────────────────────────────────────
  async function play() {
    if (!S.name) return;
    if (S.dirty && !(await save(true))) return;
    const box = $('player-box');
    box.hidden = false;
    box.replaceChildren(el('iframe', { src: `/play/${encodeURIComponent(S.name)}/?v=${Date.now()}`, title: `The video “${S.meta.title || S.name}” in the player, with its captions`, allow: 'autoplay; fullscreen' }),
      el('p', { class: 'hint', text: 'The narration\'s words are drawn into the picture as captions. The player starts without sound: use its own sound button.' }));
    box.querySelector('iframe').focus();
  }
  function showFiles(out) {
    const ul = $('files');
    ul.replaceChildren();
    const files = (out && out.files) || [];
    const names = { delivery: 'Delivery file (post this)', master: 'Recorded master', proxy: 'Fast proxy', poster: 'Cover picture', sheet: 'QA contact sheet', file: 'File' };
    const order = ['delivery', 'master', 'proxy', 'poster', 'sheet', 'file'];
    files.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
    for (const f of files) {
      const url = `/files/${encodeURIComponent(S.name)}/${encodeURIComponent(f.name)}`;
      const li = el('li', {}, el('strong', { text: names[f.kind] || 'File' }), `: ${f.name} (${(f.bytes / 1e6).toFixed(1)} MB) `,
        el('a', { href: `${url}?download=1`, download: f.name, text: `Download ${f.name}` }));
      if (/\.mp4$/.test(f.name) && f.kind !== 'file') {
        const v = el('video', { controls: true, preload: 'metadata', src: url, 'aria-label': `${names[f.kind]}: ${f.name}`, playsinline: true });
        v.append(el('track', { kind: 'captions', srclang: 'en', label: 'English', src: `/api/projects/${encodeURIComponent(S.name)}/captions.vtt`, default: true }));
        li.append(v);
      } else if (/\.png$/.test(f.name) && f.kind === 'poster') li.append(el('img', { src: url, alt: `The cover picture of ${S.meta.title || S.name}` }));
      ul.append(li);
    }
    if (out && out.judge && out.judge.score != null) ul.prepend(el('li', {}, el('strong', { text: 'Judge' }), `: score ${out.judge.score} of 100${out.judge.clears === true ? ', clears the bar ✓' : out.judge.clears === false ? ', below the bar ✗' : ''}`));
    if (!ul.children.length) ul.append(el('li', { text: 'No file yet: Render, then Encode.' }));
  }

  // ── the camera and the cut of a card ────────────────────────────────────
  function motionEditor(sc, p, ro, i) {
    const box = el('fieldset', { class: 'subfields' }, el('legend', { text: 'Camera and cut' }));
    const grid = el('div', { class: 'grid' });
    const cam = sc.camera;
    if (cam !== undefined && typeof cam !== 'string') grid.append(el('div', { class: 'field' }, el('p', { class: 'coded', text: 'The camera is written as keyframes in the file: the studio keeps it as it is.' })));
    else {
      const sel = el('select', { id: `${p}-camera`, disabled: ro, on: { change: e => { if (e.target.value) sc.camera = e.target.value; else delete sc.camera; changed(); } } });
      options(sel, [['', 'still (no move)'], ...S.cat.cameras.map(c => [c, c])], cam || '');
      grid.append(field(`${p}-camera`, 'Camera move', sel));
    }
    const tr = sc.transition;
    if (tr !== undefined && (typeof tr !== 'object' || tr === null || isCode(tr) || Array.isArray(tr))) grid.append(el('div', { class: 'field' }, el('p', { class: 'coded', text: 'The cut is written as code in the file: the studio keeps it as it is.' })));
    else {
      const demo = el('span', { class: 'cut-demo', 'aria-hidden': 'true' }, el('span', { class: 'old' }), el('span', { class: 'new' }));
      const show = t => { demo.className = `cut-demo cut-${t || 'style'}`; };
      const sel = el('select', { id: `${p}-cut`, disabled: ro, 'aria-describedby': `${p}-cut-hint`, on: { change: e => {
        const v = e.target.value, cur = sc.transition && typeof sc.transition === 'object' ? sc.transition : {};
        const next = {};
        if (cur.intro !== undefined) next.intro = cur.intro;
        if (v) { next.type = v; if (cur.type === v) Object.assign(next, cur); }
        if (Object.keys(next).length) sc.transition = next; else delete sc.transition;
        show(v); changed();
      } } });
      options(sel, [['', 'the look\'s own cut'], ...S.cat.transitions.map(t => [t.name, `${t.name} — ${t.about}`])], (tr && tr.type) || '');
      show(tr && tr.type);
      const f = field(`${p}-cut`, i === 0 ? 'Cut into this scene (the opening)' : 'Cut into this scene', sel, tr && tr.intro === false ? 'The video opens on the finished picture (no opening wipe).' : 'How the scene before turns into this one.');
      f.append(demo);
      grid.append(f);
    }
    box.append(grid);
    return box;
  }
  async function relayout(i) {
    const sc = S.video.scenes[i];
    if (!sc || typeof sc !== 'object' || isCode(sc)) return;
    if (sc.blocks !== undefined) { status(`Scene ${i + 1} shows several blocks written in the file: the studio keeps them as they are.`, 'bad'); return; }
    if (typeof sc.say !== 'string' || !sc.say.trim()) { status('Write what the narrator says first: the layout is made for the sentence.', 'bad'); const f = $(`s${i + 1}-say`); if (f) f.focus(); return; }
    const key = sc.say;
    S.layoutVariant[key] = (S.layoutVariant[key] || 0) + 1;
    try {
      const r = await api('/api/layout', { say: sc.say, index: i, count: S.video.scenes.length, variant: S.layoutVariant[key], loop: !!S.choices.loop, style: S.meta.style, topic: S.meta.title,
        avoid: [sc.block && sc.block.type].filter(Boolean) });
      for (const k of ['block', 'camera', 'transition', 'particles', 'kinetic', 'shine', 'flare']) delete sc[k];
      const keepTitle = sc.title;
      Object.assign(sc, r.scene);
      if (keepTitle !== undefined) sc.title = keepTitle;
      changed();
      renderScenes();
      const b = $(`s${i + 1}-relayout`);
      if (b) b.focus();
      const what = BLOCK_NAMES[sc.block && sc.block.type] || 'another picture';
      status(`Scene ${i + 1} now shows: ${what.toLowerCase()}. Press Another layout again for the next one, or Undo.`, 'ok');
    } catch (e) { status(e.message, 'bad'); }
  }

  // ── the start page's choices ────────────────────────────────────────────
  function radioTile(name, value, checked, kids, extra) {
    const id = `${name}-${String(value).replace(/\W+/g, '_') || 'none'}`;
    return el('label', Object.assign({ class: 'tile', for: id }, extra || {}), el('input', { type: 'radio', name, id, value, checked }), kids);
  }
  const picked = name => (document.querySelector(`input[name="${name}"]:checked`) || {}).value || '';
  function fillChoices() {
    const c = S.cat;
    const styles = c.styles.filter(s => !s.gpu && !s.name.startsWith('genome:'));
    $('c-style').replaceChildren(radioTile('c-style', '', true, [el('span', { class: 'thumb auto', 'aria-hidden': 'true', text: '?' }), el('span', { class: 'tile-name', text: 'The director\'s pick' })]),
      ...styles.map(s => radioTile('c-style', s.name, false, [
        s.thumb ? el('img', { class: 'thumb', src: `/api/thumb/style/${encodeURIComponent(s.name)}.png`, alt: '', width: 150, height: 267, loading: 'lazy' }) : el('span', { class: 'thumb auto', 'aria-hidden': 'true', text: s.name.slice(0, 2) }),
        el('span', { class: 'tile-name', text: s.name })], { title: s.look })));
    $('c-palette').replaceChildren(radioTile('c-palette', 'auto', true, [el('span', { class: 'tile-name', text: 'The director\'s pick' })]),
      radioTile('c-palette', '', false, [el('span', { class: 'tile-name', text: 'The look\'s own' })]),
      ...c.palettes.map(pl => radioTile('c-palette', pl.name, false, [el('span', { class: 'swatches', 'aria-hidden': 'true' }, pl.colors.slice(0, 6).map(col => el('span', { style: `background:${col}` }))), el('span', { class: 'tile-name', text: pl.name })], { title: pl.about })));
    const shapes = { '9:16': 'tall — phones', '16:9': 'wide — YouTube', '1:1': 'square — a feed' };
    $('c-aspect').replaceChildren(...c.aspects.map((a, k) => radioTile('c-aspect', a, k === 0, [el('span', { class: `shape shape-${a.replace(':', 'x')}`, 'aria-hidden': 'true' }), el('span', { class: 'tile-name', text: `${a} ${shapes[a] || ''}` })])));
    $('c-length').replaceChildren(radioTile('c-length', '', false, [el('span', { class: 'tile-name', text: 'The director\'s' })]),
      ...c.lengths.map(l => radioTile('c-length', String(l.seconds), l.seconds === 30, [el('span', { class: 'tile-name', text: `${l.seconds} s` })])));
    const v = c.voices, voice = $('c-voice');
    voice.replaceChildren(el('option', { value: 'auto', text: v.kokoro ? 'The neural voice (Kokoro) — installed' : v.espeak ? 'The draft voice (espeak)' : 'No voice on this machine: timing only' }));
    if (v.kokoro) {
      const og = el('optgroup', { label: 'Neural speakers (Kokoro)' });
      for (const sp of v.speakers) og.append(el('option', { value: `kokoro:${sp.name}`, text: `${sp.name} — ${sp.about}` }));
      voice.append(og);
    }
    if (v.espeak && v.kokoro) voice.append(el('option', { value: 'espeak', text: 'The draft voice (espeak) — fast, robotic' }));
    voice.append(el('option', { value: 'estimate', text: 'No voice: timing only (a silent draft)' }));
    $('c-voice-hint').textContent = v.kokoro ? 'The neural voice (Kokoro) is installed on this machine: it speaks unless you choose otherwise.'
      : v.espeak ? 'The neural voice (Kokoro) is NOT installed on this machine, so the robotic draft voice (espeak) will speak. Install it once from a terminal: reely voices install kokoro.'
        : 'No voice engine is installed (espeak-ng): the video gets its timing and captions but no voice.';
    const keysOf = x => (Array.isArray(x) ? x : x && typeof x === 'object' ? Object.keys(x) : []);
    const listOf = x => (Array.isArray(x) ? x : x && typeof x === 'object' ? keysOf(x.presets || x.genres || x.items || x) : []).map(y => (typeof y === 'string' ? y : y && (y.name || y.id))).filter(Boolean);
    if (v.presets) { $('c-preset-box').hidden = false; options($('c-preset'), [['', 'none'], ...listOf(v.presets).map(x => [x, x])], ''); }
    if (v.genres) { $('c-genre-box').hidden = false; options($('c-genre'), [['', 'the mood\'s own'], ...listOf(v.genres).map(x => [x, x])], ''); }
    options($('c-mood'), [['', 'the director\'s'], ...c.moods.map(x => [x, x])], '');
    options($('c-sfx'), c.sfx.map(x => [x.value, x.about]), 'subtle');
    options($('c-captions'), c.captions.map(x => [x.value, x.about]), 'word');
    $('c-style').addEventListener('change', choiceHints);
    $('c-aspect').addEventListener('change', choiceHints);
    $('c-length').addEventListener('change', choiceHints);
    $('c-script').addEventListener('input', choiceHints);
    choiceHints();
  }
  function scriptLines() { return $('c-script').value.split('\n').map(x => x.trim()).filter(Boolean); }
  function choiceHints() {
    const st = S.cat.styles.find(x => x.name === picked('c-style'));
    $('c-style-hint').textContent = st ? `${st.name}: ${st.look}.` : 'The director picks the look that fits the topic and differs most from your last videos.';
    const a = picked('c-aspect') || '9:16';
    $('c-aspect-hint').textContent = st && !st.aspects.includes(a) ? `The ${st.name} look draws the tall 9:16 frame only: choose another look for ${a}.` : a === '9:16' ? '' : 'A wide or square video uses a look that draws that frame.';
    const l = S.cat.lengths.find(x => String(x.seconds) === picked('c-length')), n = scriptLines().length;
    $('c-length-hint').textContent = n ? `Your ${n} sentence${n === 1 ? '' : 's'}: ${Math.min(12, Math.max(2, n))} scenes, as long as they take to say.` : l ? `${l.scenes} scenes of about ${l.words} words each.` : 'The idea decides: usually 70 to 90 seconds.';
  }
  function startChoices(forCards) {
    const ch = { aspect: picked('c-aspect') || '9:16', loop: $('c-loop').checked, arrange: $('c-arrange').checked, sfx: $('c-sfx').value, captions: $('c-captions').value, palette: picked('c-palette') };
    if (picked('c-style')) ch.style = picked('c-style');
    if (picked('c-length')) ch.length = +picked('c-length');
    if ($('c-mood').value) ch.mood = $('c-mood').value;
    if ($('c-tempo').value) ch.tempo = $('c-tempo').value;
    if (!$('c-preset-box').hidden && $('c-preset').value) ch.preset = $('c-preset').value;
    if (forCards && !ch.loop) delete ch.loop;   // an idea's card says whether it loops: unchecked, the idea decides
    return ch;
  }
  function runOptions() {
    const v = $('c-voice').value || 'auto';
    const o = { until: 'delivery', perfect: true };
    if (v.startsWith('kokoro:')) { o.narration = 'kokoro'; o.voice = v.slice(7); } else o.narration = v;
    return o;
  }
  async function makeVideo(pick) {
    const topic = $('topic').value.trim();
    if (!topic) { $('topic').focus(); status('Write your question first.', 'bad'); return; }
    const st = S.cat.styles.find(x => x.name === picked('c-style')), a = picked('c-aspect') || '9:16';
    if (st && !st.aspects.includes(a)) { status(`The ${st.name} look draws the tall 9:16 frame only: choose another look, or the tall frame.`, 'bad'); document.querySelector('input[name="c-aspect"]:checked').focus(); return; }
    status('Writing your video…', 'run');
    for (const id of ['make', 'make-picked', 'get-ideas', 'create']) $(id).disabled = true;
    try {
      const body = { topic, seed: pick ? S.seed : 0, pick: pick || 1, choices: startChoices(false), script: scriptLines(), run: runOptions() };
      if (pick && $('video-name').value.trim()) body.name = $('video-name').value.trim();
      const d = await api('/api/make', body);
      await refreshList();
      showProject(d);
      showProblems(d.problems, d.warnings);
      status(`Making “${d.meta.title}”. You can watch the steps, or edit the cards meanwhile.`, 'run');
      $('progress-h').focus();
    } catch (e) { status(e.message, 'bad'); } finally { for (const id of ['make', 'make-picked', 'get-ideas', 'create']) $(id).disabled = false; }
  }
  async function makeExisting() {
    if (!S.name || S.readOnly) return;
    if (S.dirty && !(await save(true))) { status('Fix the problems first: the video is made from the saved file.', 'bad'); return; }
    const eng = $('o-engine').value;
    try {
      const v = await api(`/api/pipeline/${encodeURIComponent(S.name)}/start`, { run: { narration: eng === 'kokoro' && !S.cat.voices.kokoro ? 'auto' : eng, until: $('o-proxy').checked ? 'proxy' : 'delivery', perfect: true } });
      showPipeline(v);
      $('progress-h').focus();
    } catch (e) { status(e.message, 'bad'); }
  }

  // ── the project list ────────────────────────────────────────────────────
  function renderProjects(list) {
    const ul = $('projects');
    ul.replaceChildren();
    for (const p of list.slice().sort((a, b) => b.modified - a.modified)) {
      const pic = p.poster ? el('img', { src: `/api/projects/${encodeURIComponent(p.name)}/poster.png?v=${Math.round(p.modified)}`, alt: '', loading: 'lazy' })
        : el('span', { class: 'no-poster', 'aria-hidden': 'true', text: (p.title || p.name).slice(0, 1).toUpperCase() });
      ul.append(el('li', {}, el('button', { type: 'button', class: 'project', 'aria-label': `Open ${p.title}${p.readOnly ? ' (read-only)' : ''}`, on: { click: () => openVideo(p.name) } },
        pic, el('span', { class: 'project-title', text: p.title }),
        el('span', { class: 'project-meta', text: [p.style, p.scenes ? `${p.scenes} scenes` : '', p.delivered ? 'delivered' : '', p.readOnly ? 'read-only' : ''].filter(Boolean).join(' · ') }))));
    }
    if (!ul.children.length) ul.append(el('li', { class: 'empty-list', text: 'No video yet. The first one you make appears here, with its cover.' }));
  }

  // ── the pipeline: one run from the words to the delivery file ───────────
  const STEP_WORD = { pending: 'waiting', running: 'working', ok: 'done', soft: 'done, with notes', skipped: 'skipped', failed: 'stopped', needs: 'needs you', cancelled: 'stopped by you' };
  function minutes(sec) { return sec < 50 ? `about ${Math.max(5, Math.round(sec / 5) * 5)} seconds` : sec < 90 ? 'about a minute' : `about ${Math.round(sec / 60)} minutes`; }
  function showPipeline(v) {
    clearTimeout(S.pipeTimer);
    const box = $('progress');
    const before = S.pipe;
    S.pipe = v;
    if (!v || v.state === 'idle') { box.hidden = true; return; }
    box.hidden = false;
    const running = v.state === 'running';
    const look = proxyOnly(v);
    $('progress-h').textContent = { running: 'Making your video', ok: look ? 'Your fast look is ready' : 'Your video is ready', failed: 'Making your video stopped', needs: 'Your video needs you', cancelled: 'Making your video was stopped' }[v.state] || 'Your video';
    $('progress-h').tabIndex = -1;
    const cur = v.steps.find(s => s.status === 'running');
    const stateText = running ? `${cur ? cur.label : 'Starting'}${cur && cur.percent ? ` — ${cur.percent} %` : ''}` : v.state === 'ok' ? (look ? 'Every step is done: the fast proxy is made, the full video is not.' : 'Every step is done.') : '';
    if ($('p-state').dataset.step !== (cur ? cur.id : v.state)) { $('p-state').dataset.step = cur ? cur.id : v.state; $('p-state').textContent = running ? `${cur ? cur.label : 'Starting'}…` : stateText; }
    $('p-bar').value = v.percent; $('p-bar').textContent = `${Math.round(v.percent)} %`;
    $('p-percent').textContent = `${Math.round(v.percent)} %`;
    $('p-eta').textContent = running && v.eta != null ? `${minutes(v.eta)} left (from ${v.etaFrom}).${v.opts.narration === 'espeak' && !S.cat.voices.kokoro ? ' The draft voice (espeak) speaks: the neural voice is not installed.' : v.opts.narration === 'estimate' ? ' No voice: timing only.' : ''}` : '';
    const ol = $('p-steps');
    ol.replaceChildren(...v.steps.map(s => el('li', { class: `p-step is-${s.status}` },
      el('span', { class: 'p-mark', 'aria-hidden': 'true', text: { ok: '✓', soft: '✓', running: '●', failed: '✗', needs: '!', skipped: '–', cancelled: '–' }[s.status] || '○' }),
      el('span', { class: 'p-label', text: s.label }),
      el('span', { class: 'p-word', text: ` — ${STEP_WORD[s.status] || s.status}${s.status === 'running' && s.percent ? `, ${s.percent} %` : ''}${['ok', 'soft'].includes(s.status) && s.seconds >= 1 ? ` in ${Math.round(s.seconds)} s` : ''}` }),
      s.note ? el('span', { class: 'p-note', text: ` (${s.note})` }) : null,
      ['failed', 'needs', 'soft'].includes(s.status) && s.lines.length ? el('ul', { class: 'p-lines' }, s.lines.slice(-8).map(l => el('li', { text: l.replace(/^[✗!]\s*/, '') }))) : null)));
    const msg = $('p-message');
    msg.hidden = !v.message;
    if (v.message && msg.dataset.text !== v.message) { msg.dataset.text = v.message; msg.className = v.state === 'cancelled' ? 'banner info' : 'banner'; msg.replaceChildren(el('strong', { text: v.state === 'needs' ? 'This needs you. ' : v.state === 'cancelled' ? 'Stopped. ' : 'Stopped. ' }), v.message.replace(/^Stopped\.\s*/, '')); }
    if (!v.message) msg.dataset.text = '';
    $('p-cancel').hidden = !running;
    $('p-resume').hidden = !['failed', 'needs', 'cancelled'].includes(v.state);
    $('p-continue').hidden = !(v.state === 'needs' && v.steps.some(s => s.id === 'check' && s.status === 'needs'));
    $('p-again').hidden = v.state !== 'ok';
    pipeVideos(v);
    if (running) S.pipeTimer = setTimeout(pollPipeline, 1000);
    else if (before && before.state === 'running') pipeEnded(v);
  }
  /** A run that stopped, as asked, at the fast proxy: only the small proxy exists, no full video and no delivery file. */
  function proxyOnly(v) { return !!v && v.state === 'ok' && !!v.opts && v.opts.until === 'proxy'; }
  const PROXY_NEXT = 'To make the full video and the file to post, untick “Fast proxy only” and choose Make my video.';
  function pipeVideos(v) {
    const files = (S.data.outputs && S.data.outputs.files) || [];
    const url = f => `/files/${encodeURIComponent(S.name)}/${encodeURIComponent(f.name)}`;
    const vid = (f, label) => { const e = el('video', { controls: true, preload: 'metadata', src: `${url(f)}?v=${Math.round(f.modified)}`, 'aria-label': label, playsinline: true });
      e.append(el('track', { kind: 'captions', srclang: 'en', label: 'English', src: `/api/projects/${encodeURIComponent(S.name)}/captions.vtt`, default: true })); return e; };
    const done = id => v.steps.some(s => s.id === id && ['ok', 'soft'].includes(s.status));
    const proxy = files.find(f => f.kind === 'proxy'), del = files.filter(f => f.kind === 'delivery').sort((a, b) => b.modified - a.modified)[0];
    const pb = $('p-proxy'), rb = $('p-result');
    const showR = v.state === 'ok' && del && done('encode');
    const showP = !showR && proxy && done('proxy');
    if (showP && pb.dataset.stamp !== `${proxy.modified}:${proxyOnly(v)}`) { pb.dataset.stamp = `${proxy.modified}:${proxyOnly(v)}`; pb.replaceChildren(vid(proxy, 'A fast look: the small proxy of your video'), el('figcaption', { text: proxyOnly(v) ? `A fast look (small and quick): only this proxy is made. ${PROXY_NEXT}` : 'A fast look (small and quick). The full video is still being made.' })); }
    pb.hidden = !showP;
    if (showR && rb.dataset.stamp !== String(del.modified)) { rb.dataset.stamp = String(del.modified); rb.replaceChildren(vid(del, `Your video: ${del.name}`),
      el('figcaption', {}, `${del.name}, ${(del.bytes / 1e6).toFixed(1)} MB. `, el('a', { class: 'download', href: `${url(del)}?download=1`, download: del.name, text: 'Download the video' }))); }
    rb.hidden = !showR;
  }
  async function pollPipeline() {
    if (!S.name) return;
    try {
      const name = S.name;
      const v = await api(`/api/pipeline/${encodeURIComponent(name)}`);
      if (name !== S.name) return;
      const was = S.pipe ? S.pipe.steps.filter(s => ['ok', 'soft'].includes(s.status)).length : 0;
      if (v.steps.filter(s => ['ok', 'soft'].includes(s.status)).length !== was) await refreshOutputs();
      showPipeline(v);
    } catch (e) { S.pipeTimer = setTimeout(pollPipeline, 3000); }
  }
  async function refreshOutputs() {
    try {
      const d = await api(`/api/projects/${encodeURIComponent(S.name)}`);
      S.data.outputs = d.outputs; S.data.narration = d.narration;
      if (!S.dirty && d.sha !== S.data.sha) { const p = S.pipe; showProject(d, true); S.pipe = p; }
      else { showFiles(d.outputs); showNarration(); }
    } catch (e) { /* the next poll tries again */ }
  }
  async function pipeEnded(v) {
    await refreshOutputs();
    pipeVideos(S.pipe || v);
    refreshJobs();
    const failed = v.steps.find(s => ['failed', 'needs'].includes(s.status));
    if (proxyOnly(v)) { status(`The fast look is ready: the small proxy plays above. The full video is not made yet. ${PROXY_NEXT}`, 'ok'); say('The fast look is ready.'); }
    else if (v.state === 'ok') { status('Your video is ready: it plays above, and Download the video saves it.', 'ok'); say('Your video is ready.'); }
    else if (v.state === 'cancelled') status('Stopped. Resume goes on from where it stopped.', 'bad');
    else status(`${failed ? failed.label : 'A step'} ${v.state === 'needs' ? 'needs you' : 'stopped'}: the message above says what to do.`, 'bad');
    if (failed) showProblems(failed.lines.map(l => l.replace(/^[✗!]\s*/, '')), []);
  }
  async function pipeAction(what, body) {
    if (!S.name) return;
    if (what === 'start' && S.dirty && !(await save(true))) return;
    try { showPipeline(await api(`/api/pipeline/${encodeURIComponent(S.name)}/${what}`, body || {})); } catch (e) { status(e.message, 'bad'); }
  }

  // ── variants ────────────────────────────────────────────────────────────
  async function openVariants() {
    if (!S.name || S.readOnly) return;
    $('variants').hidden = false;
    $('variants-h').tabIndex = -1; $('variants-h').focus();
    const r = await api(`/api/projects/${encodeURIComponent(S.name)}/variants`).catch(() => ({ variants: [] }));
    if (r.variants.length) { S.variantSeed = r.seed || 0; showVariants(r); $('variants-status').textContent = 'These are the last variants made. Three other variants makes new ones.'; } else makeVariants(0);
  }
  async function makeVariants(seed) {
    if (S.dirty && !(await save(true))) return;
    S.variantSeed = seed;
    $('variants-list').replaceChildren();
    $('variants-status').replaceChildren(el('span', { class: 'spinner', 'aria-hidden': 'true' }), 'Making three variants and a frame of each… this takes a minute.');
    $('variants-more').disabled = true;
    try {
      const j = await api(`/api/projects/${encodeURIComponent(S.name)}/variants`, { seed });
      let v = j;
      while (['queued', 'running', 'cancelling'].includes(v.status)) v = await api(`/api/jobs/${j.id}?wait=10&since=${v.next || 0}`);
      const r = await api(`/api/projects/${encodeURIComponent(S.name)}/variants`);
      showVariants(r);
      $('variants-status').textContent = r.variants.length ? `${r.variants.length} variant${r.variants.length === 1 ? '' : 's'} beside the video as it is. Adopt one, or make three others.` : 'No variant could be made for this video (the Jobs log says why).';
      refreshJobs();
    } catch (e) { $('variants-status').textContent = e.message; } finally { $('variants-more').disabled = false; }
  }
  function showVariants(r) {
    const ul = $('variants-list');
    const stamp = Date.now();
    const pic = (k, alt) => el('img', { src: `/api/projects/${encodeURIComponent(S.name)}/variant/${k}.png?v=${stamp}`, alt, width: 180, height: 320, loading: 'lazy' });
    ul.replaceChildren(el('li', {}, el('figure', {}, r.original ? pic(0, 'The first frame of the video as it is') : el('div', { class: 'empty', text: 'as it is' }), el('figcaption', {}, el('strong', { text: 'As it is' }), el('span', { class: 'hint', text: `${S.meta.style}${S.meta.palette ? ', ' + S.meta.palette : ''}` })))),
      ...r.variants.map(v => el('li', {}, el('figure', {}, v.thumb ? pic(v.k, `The first frame of variant ${v.k}: ${v.what}`) : el('div', { class: 'empty', text: 'no frame' }),
        el('figcaption', {}, el('strong', { text: `Variant ${v.k}` }), el('span', { class: 'hint', text: v.what }),
          el('button', { type: 'button', class: 'small primary', text: 'Adopt', 'aria-label': `Adopt variant ${v.k}: ${v.what}`, on: { click: () => adoptVariant(v.k) } }))))));
  }
  async function adoptVariant(k) {
    if (!confirm(`Make variant ${k} the video? The video as it is now is kept as a backup.`)) return;
    $('variants-status').textContent = 'Adopting…';
    try {
      const d = await api(`/api/projects/${encodeURIComponent(S.name)}/adopt`, { pick: k });
      showProject(d);
      showProblems(d.problems, d.warnings);
      await refreshList();
      status(`Variant ${k} is now the video. Press Make my video to render it.`, 'ok');
      $('make-existing').focus();
    } catch (e) { $('variants-status').textContent = e.message; status(e.message, 'bad'); }
  }

  // ── the keyboard ────────────────────────────────────────────────────────
  function typing(t) { return t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)); }
  function sceneIndexOfFocus() {
    const card = document.activeElement && document.activeElement.closest && document.activeElement.closest('.card');
    return card ? [...$('scenes').children].indexOf(card) : -1;
  }
  document.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 's' || e.key === 'S')) { e.preventDefault(); save(); return; }
    if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'z' || e.key === 'Z') && !typing(e.target) && S.name) { e.preventDefault(); travel(e.shiftKey ? 1 : -1); return; }
    if (e.ctrlKey || e.metaKey || e.altKey || typing(e.target) || $('help').open) return;
    const k = e.key;
    if (k === '?') { e.preventDefault(); $('help').showModal(); }
    else if (k === 'n' || k === 'N') { e.preventDefault(); newVideo(); }
    else if (k === 'o' || k === 'O') { e.preventDefault(); $('open-video').focus(); }
    else if (k === 'p' || k === 'P') { if (S.name) { e.preventDefault(); play(); } }
    else if (k === 'l' || k === 'L') { if (S.name) { e.preventDefault(); $('log-box').open = true; $('log').focus(); } }
    else if (k === ']' || k === '[') {
      const n = (S.video && S.video.scenes || []).length;
      if (!n) return;
      e.preventDefault();
      const i = sceneIndexOfFocus();
      const j = k === ']' ? Math.min(n - 1, i + 1) : Math.max(0, (i < 0 ? 1 : i) - 1);
      const h = $(`scene-${j + 1}-h`);
      if (h) { h.focus(); h.scrollIntoView({ block: 'start', behavior: reduced() ? 'auto' : 'smooth' }); }
    } else if (k === 'f' || k === 'F') {
      const i = sceneIndexOfFocus();
      if (i >= 0) { e.preventDefault(); previewFrame(i); }
    }
  });
  function newVideo() {
    if (S.dirty && !confirm('You have unsaved changes. Start a new video and lose them?')) return;
    S.name = null; setDirty(false); clearTimeout(S.autoTimer); clearTimeout(S.pipeTimer);
    refreshList().catch(() => {});
    $('editor').hidden = true; $('side').hidden = true; $('start').hidden = false;
    $('open-video').value = '';
    document.title = 'Reely Studio';
    $('topic').focus();
  }
  window.addEventListener('beforeunload', e => { if (S.dirty) { e.preventDefault(); e.returnValue = ''; } });

  // ── installing ──────────────────────────────────────────────────────────
  let installEvent = null;
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvent = e; $('install').hidden = false; });
  $('install').addEventListener('click', async () => { if (!installEvent) return; installEvent.prompt(); await installEvent.userChoice; installEvent = null; $('install').hidden = true; });
  if ('serviceWorker' in navigator && location.protocol === 'http:' && /^(127\.0\.0\.1|localhost)$/.test(location.hostname)) navigator.serviceWorker.register('/sw.js').catch(() => {});

  // ── wiring ──────────────────────────────────────────────────────────────
  async function boot() {
    $('topic-form').addEventListener('submit', e => { e.preventDefault(); getIdeas(0); });
    $('make').addEventListener('click', () => makeVideo(null));
    $('make-picked').addEventListener('click', () => makeVideo(+(document.querySelector('input[name="concept"]:checked') || {}).value || 1));
    $('make-existing').addEventListener('click', () => makeExisting());
    $('undo').addEventListener('click', () => travel(-1));
    $('redo').addEventListener('click', () => travel(1));
    $('autosave').addEventListener('change', () => { if ($('autosave').checked && S.dirty) queueAutosave(); else clearTimeout(S.autoTimer); });
    $('p-cancel').addEventListener('click', () => pipeAction('cancel'));
    $('p-resume').addEventListener('click', () => pipeAction('start', { resume: true }));
    $('p-continue').addEventListener('click', () => pipeAction('start', { resume: true, skip: ['check', 'perfect'] }));
    $('p-again').addEventListener('click', () => makeExisting());
    $('variants-open').addEventListener('click', () => openVariants());
    $('variants-more').addEventListener('click', () => makeVariants(S.variantSeed + 1));
    $('variants-close').addEventListener('click', () => { $('variants').hidden = true; $('variants-open').focus(); });
    $('more-ideas').addEventListener('click', () => getIdeas(S.seed + 1));
    $('create-form').addEventListener('submit', createVideo);
    $('video-name').addEventListener('input', e => { $('name-echo').textContent = e.target.value || 'name'; });
    $('open-video').addEventListener('change', e => openVideo(e.target.value));
    $('new-video').addEventListener('click', newVideo);
    $('help-open').addEventListener('click', () => $('help').showModal());
    $('save').addEventListener('click', () => save());
    $('add-scene').addEventListener('click', addScene);
    $('play').addEventListener('click', play);
    for (const b of document.querySelectorAll('#side [data-job]')) b.addEventListener('click', () => runJob(b.dataset.job));
    for (const id of ['v-title', 'v-tempo']) $(id).addEventListener('input', () => { changed(); if (id === 'v-title') $('editor-h').textContent = $('v-title').value || S.name; });
    for (const id of ['v-style', 'v-palette', 'v-mood', 'v-key', 'v-arp', 'v-sub', 'v-deliver', 'v-form', 'v-follow', 'v-foley', 'v-tension', 'v-lanes', 'v-aspect', 'v-loop', 'v-arrange', 'v-sfx', 'v-captions']) $(id).addEventListener('change', () => {
      changed();
      if (id === 'v-style') { styleHint(); readVideoForm(); renderScenes(); $('v-style').focus(); }
      if (id === 'v-palette') paletteHint();
    });
    try {
      S.cat = await api('/api/catalog');
      fillChoices();
      await refreshList();
      refreshJobs();
      const want = new URLSearchParams(location.search).get('open');
      if (want) await openVideo(want);
      document.body.dataset.ready = '1';
    } catch (e) { status(`The studio could not load its catalog: ${e.message}`, 'bad'); }
  }
  boot();
})();
