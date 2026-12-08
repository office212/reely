"""
_devedit.py — the live editor of `reely dev`: a timeline of the scenes and a panel of the selected scene's fields beside
the preview. The page is a shell around the preview (an iframe of the built video, which reloads itself after every
rebuild and comes back to the same time); a change in the panel is written into the scene file by tools/_scenesrc.py
(one value replaced or one property inserted, nothing else touched) and the dev server's watcher rebuilds from there.

The server stays on the loopback interface: editing is off when `reely dev --host` names another one, and every edit
carries the page's token (a page of another site can neither read the token nor send the header without it). An edit
names the hash of the text the panel was built from; when the file changed on disk in between (an editor saved it),
the edit is refused and the panel reloads. Pure Python, testable without a browser: tests/unit/devedit_test.py; the
page itself: tests/browser/dev_editor.py.
"""
import hashlib
import html as htmllib
import ipaddress
import json
import os
import secrets
import shutil
from pathlib import Path

from tools import _scenesrc as scenesrc


def is_loopback(host):
    if host in ("localhost", "::1"):
        return True
    try:
        return ipaddress.ip_address(host).is_loopback
    except ValueError:
        return False


def new_token():
    return secrets.token_hex(16)


def read_source(scene):
    """The file's text exactly (no newline translation) and its hash."""
    data = Path(scene).read_bytes()
    return data.decode("utf-8"), hashlib.sha1(data).hexdigest()


def write_source(scene, text):
    """Replace the file atomically (temp file beside it, then rename), keeping its mode."""
    scene = Path(scene)
    tmp = scene.with_name("." + scene.name + ".reely-edit")
    tmp.write_bytes(text.encode("utf-8"))
    try:
        shutil.copymode(scene, tmp)
    except OSError:
        pass
    os.replace(tmp, scene)


def payload(scene, html=None, version=0, error="", editable=True):
    """What the panel and the timeline show: the scenes (start, length, title, fields) and the file's hash."""
    text, sha = read_source(scene)
    try:
        rows, why = scenesrc.scenes(text), ""
        if not rows:
            why = scenesrc.scenes_array(text)[1] or ""
    except scenesrc.SourceError as e:
        rows, why = [], f"the scene file cannot be read for editing: {e}"
    starts, style, title = [], None, None
    if html and Path(html).is_file():
        import record
        try:
            n, starts = record.read_format(html)
            meta = record.read_meta(html)
            style, title = meta.get("style"), meta.get("title")
        except (OSError, ValueError, TypeError):
            starts = []
    n = max(len(rows), max(0, len(starts) - 1))
    out = []
    for i in range(n):
        row = rows[i] if i < len(rows) else {"index": i, "editable": False, "why": why or "not in the text", "fields": []}
        t = next((f["value"] for f in row["fields"] if f["id"] == "title"), None)
        out.append({**row, "title": (t or "").replace("*", "") if isinstance(t, str) else "",
                    "start": starts[i] if i + 1 < len(starts) else None,
                    "duration": round(starts[i + 1] - starts[i], 4) if i + 1 < len(starts) else None})
    return {"version": version, "error": error, "sha": sha, "file": Path(scene).name, "title": title, "style": style,
            "editing": bool(editable), "why": why if not rows else "", "narrated": scenesrc.narrated(text), "scenes": out}


def apply(scene, body, editable=True):
    """One edit from the panel → (HTTP status, reply dict). body: {scene, field, value, sha}."""
    if not editable:
        return 403, {"error": "editing is off: this dev server listens beyond this machine (--host); run it on 127.0.0.1 to edit"}
    if not isinstance(body, dict) or not isinstance(body.get("scene"), int) or not isinstance(body.get("field"), str):
        return 400, {"error": "an edit names a scene (a number) and a field"}
    text, sha = read_source(scene)
    if body.get("sha") and body["sha"] != sha:
        return 409, {"error": "the scene file changed on disk since the panel read it — the panel has been reloaded; make the change again", "sha": sha}
    try:
        new = scenesrc.set_field(text, body["scene"], body["field"], body.get("value"))
    except scenesrc.SourceError as e:
        return 422, {"error": str(e), "sha": sha}
    if new == text:
        return 200, {"ok": True, "changed": False, "sha": sha}
    write_source(scene, new)
    return 200, {"ok": True, "changed": True, "sha": hashlib.sha1(new.encode("utf-8")).hexdigest()}


SHELL = r"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>reely dev · __NAME__</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
:root{color-scheme:dark;--bg:#111318;--panel:#1a1d24;--line:#2c313c;--ink:#e8eaf0;--dim:#9aa3b5;--acc:#6cb4ff;--bad:#ff9a8a;--ok:#8fe3a3}
*{box-sizing:border-box}html,body{margin:0;height:100%;background:var(--bg);color:var(--ink);font:14px/1.4 system-ui,-apple-system,Segoe UI,sans-serif}
#app{display:grid;grid-template-columns:1fr 360px;grid-template-rows:1fr 132px;height:100vh}
#stagebox{grid-column:1;grid-row:1;min-height:0;display:flex;align-items:stretch;justify-content:center;background:#000}
#stage{border:0;width:100%;height:100%;display:block}
#panel{grid-column:2;grid-row:1 / span 2;background:var(--panel);border-left:1px solid var(--line);overflow:auto;padding:14px 16px 24px}
#timeline{grid-column:1;grid-row:2;display:flex;gap:4px;padding:8px;overflow-x:auto;border-top:1px solid var(--line);background:var(--panel)}
.cell{flex:1 0 76px;min-width:76px;display:flex;gap:6px;align-items:stretch;text-align:left;background:#22262f;color:var(--ink);border:2px solid transparent;border-radius:6px;padding:4px;cursor:pointer;font:inherit;overflow:hidden}
.cell:hover{background:#2a2f3a}.cell:focus-visible{outline:2px solid var(--acc);outline-offset:1px}
.cell.sel{border-color:var(--acc)}.cell.now{background:#2b3446}
.cell canvas{width:54px;height:96px;flex:none;border-radius:3px;background:#0b0c10}
.cell .meta{display:flex;flex-direction:column;min-width:0}.cell b{font-size:13px}.cell .t{font-size:12px;color:var(--dim);overflow:hidden;text-overflow:ellipsis;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical}
.cell .d{margin-top:auto;font:12px ui-monospace,monospace;color:var(--dim)}
h1{font-size:13px;font-weight:600;color:var(--dim);margin:0 0 2px}h2{font-size:18px;margin:4px 0 12px}
label{display:block;margin:10px 0 3px;font-size:12px;color:var(--dim)}
input,select,textarea{width:100%;background:#0f1115;color:var(--ink);border:1px solid var(--line);border-radius:5px;padding:6px 8px;font:inherit}
textarea{min-height:64px;resize:vertical}input:focus,select:focus,textarea:focus{outline:2px solid var(--acc);border-color:transparent}
[disabled]{opacity:.6}.why{font-size:12px;color:var(--dim);margin:2px 0 0}
#status{min-height:20px;font-size:12px;margin:10px 0;color:var(--dim);white-space:pre-wrap}#status.bad{color:var(--bad)}#status.ok{color:var(--ok)}
.note{font-size:12px;color:var(--dim);margin-top:16px;border-top:1px solid var(--line);padding-top:10px}
@media (prefers-reduced-motion:reduce){*{transition:none!important}}
</style></head>
<body>
<div id="app">
  <main id="stagebox"><iframe id="stage" src="/__reely/stage" title="the video preview"></iframe></main>
  <aside id="panel" aria-label="the selected scene">
    <h1 id="file">__NAME__</h1><h2 id="head">Pick a scene in the timeline</h2>
    <div id="status" role="status" aria-live="polite"></div>
    <form id="fields" onsubmit="return false"></form>
    <p class="note">A change here is written into the scene file — only that value — and the preview rebuilds. Everything else: edit the file; the panel follows.</p>
  </aside>
  <nav id="timeline" aria-label="scenes"></nav>
</div>
<script>
(function () {
  'use strict';
  var TOKEN = '__TOKEN__', data = null, sel = -1, version = null, thumbs = {}, pending = null, held = null;
  var $ = function (id) { return document.getElementById(id); }, frame = $('stage');
  function win() { try { return frame.contentWindow; } catch (e) { return null; } }
  function player() { var w = win(); return w && w.player && w.__ready === true ? w.player : null; }
  function status(msg, kind) { var s = $('status'); s.textContent = msg || ''; s.className = kind || ''; }
  function sceneAt(t) { if (!data) return -1; for (var i = data.scenes.length - 1; i >= 0; i--) { var s = data.scenes[i]; if (s.start != null && t >= s.start - 1e-6) return i; } return -1; }
  function load(then) {
    return fetch('/__reely/scenes', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (d) {
      data = d; drawTimeline(); drawPanel(); if (then) then();
    });
  }
  function drawTimeline() {
    var tl = $('timeline'); tl.textContent = '';
    data.scenes.forEach(function (s, i) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'cell' + (i === sel ? ' sel' : ''); b.dataset.scene = String(i);
      b.setAttribute('aria-label', 'scene ' + (i + 1) + (s.title ? ': ' + s.title : '') + (s.duration ? ', ' + s.duration.toFixed(1) + ' seconds' : ''));
      if (s.duration) b.style.flexGrow = String(Math.max(0.5, s.duration));
      var c = document.createElement('canvas'); c.width = 54; c.height = 96; b.appendChild(c);
      if (thumbs[i]) c.getContext('2d').drawImage(thumbs[i], 0, 0);
      var m = document.createElement('span'); m.className = 'meta';
      m.innerHTML = '<b></b><span class="t"></span><span class="d"></span>';
      m.children[0].textContent = String(i + 1); m.children[1].textContent = s.title || '—';
      m.children[2].textContent = s.duration ? s.duration.toFixed(1) + ' s' : '';
      b.appendChild(m); b.addEventListener('click', function () { select(i, true); }); tl.appendChild(b);
    });
  }
  function control(f) {
    var el;
    if (f.kind === 'choice') {
      el = document.createElement('select');
      var none = document.createElement('option'); none.value = ''; none.textContent = '(not set)'; el.appendChild(none);
      (f.choices || []).forEach(function (c) { var o = document.createElement('option'); o.value = String(c); o.textContent = String(c); el.appendChild(o); });
      el.value = f.value == null ? '' : String(f.value);
      el.addEventListener('change', function () { send(f, el.value); });
    } else if (f.kind === 'bool') {
      el = document.createElement('select');
      ['true', 'false'].forEach(function (c) { var o = document.createElement('option'); o.value = c; o.textContent = c; el.appendChild(o); });
      el.value = String(!!f.value); el.addEventListener('change', function () { send(f, el.value); });
    } else {
      el = document.createElement(f.kind === 'longtext' ? 'textarea' : 'input');
      if (f.kind === 'number') { el.inputMode = 'decimal'; }
      el.value = f.value == null ? '' : String(f.value);
      var commit = function () { var v = el.value; if (v !== (f.value == null ? '' : String(f.value))) send(f, v); };
      el.addEventListener('change', commit);
      el.addEventListener('keydown', function (e) { if (e.key === 'Enter' && (f.kind !== 'longtext' || e.ctrlKey || e.metaKey)) { e.preventDefault(); commit(); } });
    }
    el.id = 'f-' + f.id.replace(/\./g, '-'); el.name = f.id; el.dataset.field = f.id;
    if (!f.editable || !data.editing) { el.disabled = true; }
    return el;
  }
  function drawPanel() {
    var box = $('fields'); box.textContent = '';
    if (data.error) status(data.error, 'bad');
    if (sel < 0 || !data.scenes[sel]) { $('head').textContent = data.why || 'Pick a scene in the timeline'; return; }
    var s = data.scenes[sel];
    $('head').textContent = 'Scene ' + (sel + 1) + (s.title ? ' · ' + s.title : '');
    if (!s.editable) { var p = document.createElement('p'); p.className = 'why'; p.textContent = s.why; box.appendChild(p); return; }
    s.fields.forEach(function (f) {
      var el = control(f), l = document.createElement('label'); l.htmlFor = el.id; l.textContent = f.label; box.appendChild(l); box.appendChild(el);
      if (!f.editable && f.why) { var w = document.createElement('p'); w.className = 'why'; w.textContent = f.why; box.appendChild(w); }
    });
  }
  function snap(i) {
    var w = win(), c = w && w.document.getElementById('rl-stage'); if (!c || !c.width) return;
    var t = document.createElement('canvas'); t.width = 54; t.height = 96;
    try { t.getContext('2d').drawImage(c, 0, 0, 54, 96); thumbs[i] = t; } catch (e) { return; }
    var cell = document.querySelector('.cell[data-scene="' + i + '"] canvas'); if (cell) cell.getContext('2d').drawImage(t, 0, 0);
  }
  function select(i, seek) {
    sel = i; drawTimeline(); drawPanel();
    var p = player(), s = data.scenes[i];
    if (seek && p && s && s.start != null) {
      p.pause(); p.jump(s.start + (s.duration || 0) * 0.6);
      requestAnimationFrame(function () { requestAnimationFrame(function () { snap(i); }); });
    }
  }
  function send(f, value) {
    status('saving ' + f.label + '…');
    pending = { scene: sel, at: Date.now() };
    fetch('/__reely/edit', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Reely-Token': TOKEN },
      body: JSON.stringify({ scene: sel, field: f.id, value: value, sha: data.sha }) })
      .then(function (r) { return r.json().then(function (j) { return [r.status, j]; }); })
      .then(function (rj) {
        var j = rj[1];
        if (rj[0] !== 200) { pending = null; status('✗ ' + j.error, 'bad'); load(); return; }
        data.sha = j.sha;
        if (!j.changed) { pending = null; status('unchanged'); return; }
        delete thumbs[sel]; status('saved — rebuilding…');
      }).catch(function (e) { pending = null; status('✗ ' + e, 'bad'); });
  }
  setInterval(function () {
    fetch('/__reely', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (s) {
      if (version === null) version = s.version;
      else if (s.version !== version) {
        version = s.version;
        load(function () {
          if (s.error) status(s.error, 'bad');
          else if (pending) { status('✓ rebuilt — the preview shows the change', 'ok'); pending = null; }
        });
      }
    }).catch(function () {});
  }, 300);
  setInterval(function () {
    var p = player(); if (!p || !data) return;
    held = p.playing ? null : p.time;  // a paused preview stays paused, on its frame, through the rebuild's reload
    var i = sceneAt(p.time);
    document.querySelectorAll('.cell').forEach(function (c) { c.classList.toggle('now', +c.dataset.scene === i); });
    if (i >= 0 && !p.playing && !thumbs[i]) snap(i);
  }, 250);
  frame.addEventListener('load', function () {
    var keep = held, w = win();
    if (keep === null || !w) return;
    var hold = function () { var p = player(); if (p) { p.pause(); p.jump(keep); } };
    if (w.__ready === true) hold(); else w.addEventListener('reel:ready', function () { setTimeout(hold, 0); });
  });
  window.reelyEditor = { select: select, get data() { return data; }, get selected() { return sel; } };
  load(function () { if (data.scenes.length) select(0, false); });
})();
</script>
</body></html>
"""


def shell(name, token):
    return SHELL.replace("__NAME__", htmllib.escape(name)).replace("__TOKEN__", token)


def reply_json(obj):
    return json.dumps(obj, ensure_ascii=False).encode("utf-8")
