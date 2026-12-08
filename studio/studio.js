/* Reely Studio — the page. Plain JavaScript, no build step. Every element is made with el() (never innerHTML with data),
   every input has a <label>, the job status is announced politely, and nothing moves under prefers-reduced-motion. */
(function () {
  'use strict';

  const $ = id => document.getElementById(id);
  const S = {
    cat: null, name: null, data: null, video: null, meta: null, dirty: false, readOnly: null,
    job: null, source: null, seed: 0, topic: '', concepts: [], frameStamp: {},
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
  };
  const BLOCK_NAMES = { figure: 'One picture', comparison: 'Two things side by side', cutaway: 'A cross-section in layers', flow: 'Steps with arrows', counter: 'A big number that counts',
    timeline: 'Events on a line', zoom: 'Zoom into a detail', graph: 'A chart', kinetic: 'The narration as moving words' };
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
      box.append(el('label', { class: 'concept', for: id },
        el('span', { class: 'pick' }, el('input', { type: 'radio', name: 'concept', id, value: c.rank, checked: i === 0, required: true, 'aria-describedby': `${id}-d` }),
          `Idea ${c.rank}: ${c.label} (score ${c.score} of 100)`),
        el('dl', { id: `${id}-d` },
          el('dt', { text: 'Thesis' }), el('dd', { text: c.thesis }),
          el('dt', { text: 'Look' }), el('dd', {}, `${c.style} — ${c.look || ''}`, c.worlds && c.worlds.length ? `; from scene ${c.worlds[0].from.split(':')[0]} it turns ${c.worlds[0].style}` : ''),
          el('dt', { text: 'Colours' }), el('dd', {}, `${c.palette} — ${c.paletteAbout || ''}`, sw),
          el('dt', { text: 'Music' }), el('dd', { text: `${c.music.mood}, ${c.music.tempo} beats a minute, key of ${c.music.key}` }),
          el('dt', { text: 'Shape' }), el('dd', { text: `${c.tension} — ${c.tensionAbout || ''}` }),
          el('dt', { text: 'Length' }), el('dd', { text: c.loop ? `a seamless loop of about ${c.seconds} s, ${c.scenes} scenes` : `about ${c.seconds} s, ${c.scenes} scenes` }),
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
      const d = await api('/api/create', { topic: S.topic, seed: S.seed, pick, name });
      await refreshList();
      showProject(d);
      showProblems(d.problems, d.warnings);
      status(`Created videos/${d.name}.scene.js. Fill in each scene's title and what the narrator says, then Save.`, 'ok');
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

  function showProject(d) {
    S.name = d.name; S.data = d; S.video = clone(d.video || {}); S.meta = clone(d.meta || {}); S.readOnly = d.readOnly || null;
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
    styleHint(); paletteHint();
    for (const e of document.querySelectorAll('#video-form input, #video-form select')) e.disabled = !!S.readOnly;
  }
  function styleHint() {
    const s = S.cat.styles.find(x => x.name === $('v-style').value);
    $('v-style-hint').textContent = s ? s.look : '';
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
  function changed() { setDirty(true); }

  function sceneCard(sc, i, n) {
    const ro = !!S.readOnly || !sc || typeof sc !== 'object' || isCode(sc);
    const p = `s${i + 1}`;
    const titleOf = () => { const t = sc && sc.title; return typeof t === 'string' ? t : t && typeof t === 'object' && typeof t.text === 'string' ? t.text : ''; };
    const head = el('h4', { id: `scene-${i + 1}-h`, tabindex: '-1' }, `Scene ${i + 1}`, titleOf() ? `: ${titleOf().replace(/\*/g, '')}` : '');
    const tools = el('div', { class: 'card-tools', role: 'group', 'aria-label': `Scene ${i + 1} tools` },
      el('button', { type: 'button', class: 'small', id: `${p}-frame`, text: 'Preview a frame', on: { click: () => previewFrame(i) } }),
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
    // a realistic shot
    if (sc.shot !== undefined || (S.meta.style || '') === 'realistic') fields.append(shotEditor(sc, p, ro));
    // the block
    fields.append(blockEditor(sc, p, ro, i));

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
    grid.append(blockField(b, { k: b.land !== undefined ? 'land' : 'at', label: b.land !== undefined ? 'Arrived by (seconds or @word)' : 'Appears at (seconds or @word)' }, `${p}-b-at`, ro,
      'Leave empty for the default. @word: when the narrator says that word.'));
    box.append(grid);
    return box;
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
  async function save(quiet) {
    if (!S.name || S.readOnly) return true;
    readVideoForm();
    if (!S.meta.title) { $('v-title').focus(); status('The video needs a title.', 'bad'); return false; }
    status('Saving and building…', 'run');
    $('save').disabled = true;
    try {
      const d = await api(`/api/projects/${encodeURIComponent(S.name)}`, { sha: S.data.sha, meta: S.meta, video: S.video });
      const focusId = document.activeElement && document.activeElement.id;
      showProject(d);
      if (focusId && $(focusId)) $(focusId).focus();
      showProblems(d.problems, d.warnings);
      if (d.problems.length) status(`Saved, but the video does not build: ${d.problems.length} problem${d.problems.length > 1 ? 's' : ''} (see Problems).`, 'bad');
      else if (!quiet) status(d.saved ? `Saved${d.retimed ? ' and timed again' : ''}. The video builds.` : 'Nothing to save: the file is unchanged. The video builds.', 'ok');
      await refreshList();
      return !d.problems.length;
    } catch (e) {
      status(e.message, 'bad');
      if (e.data && e.data.conflict) showProblems([e.message], []);
      return false;
    } finally { $('save').disabled = !!S.readOnly; }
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
    if (kind === 'render') options.proxy = $('o-proxy').checked;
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
      judge: ok ? 'The video clears the bar.' : 'The video is below the bar (see the log).', render: ok ? 'The video file is recorded.' : '',
      encode: ok ? 'The delivery file is ready (see Files).' : '', preview: ok ? 'The frame is ready.' : '' }[v.kind] || '';
    status(`${v.label} ${ok ? 'finished' : v.status === 'cancelled' ? 'was cancelled' : `failed (exit ${v.code})`}${v.seconds ? ` in ${v.seconds} s` : ''}. ${what}`, ok ? 'ok' : 'bad');
    if (v.kind === 'check' || v.kind === 'judge') {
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

  // ── the keyboard ────────────────────────────────────────────────────────
  function typing(t) { return t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)); }
  function sceneIndexOfFocus() {
    const card = document.activeElement && document.activeElement.closest && document.activeElement.closest('.card');
    return card ? [...$('scenes').children].indexOf(card) : -1;
  }
  document.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 's' || e.key === 'S')) { e.preventDefault(); save(); return; }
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
    S.name = null; setDirty(false);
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
    for (const id of ['v-style', 'v-palette', 'v-mood', 'v-key', 'v-arp', 'v-sub', 'v-deliver']) $(id).addEventListener('change', () => {
      changed();
      if (id === 'v-style') { styleHint(); readVideoForm(); renderScenes(); $('v-style').focus(); }
      if (id === 'v-palette') paletteHint();
    });
    try {
      S.cat = await api('/api/catalog');
      await refreshList();
      refreshJobs();
      const want = new URLSearchParams(location.search).get('open');
      if (want) await openVideo(want);
      document.body.dataset.ready = '1';
    } catch (e) { status(`The studio could not load its catalog: ${e.message}`, 'bad'); }
  }
  boot();
})();
