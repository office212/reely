"""
studio — `reely studio` in a real browser (tools/studio.py, studio/): the no-code flow and its accessibility.

  flow       a studio on a temp folder; the keyboard only: a topic (Enter) → three concepts → Create → a card's say typed →
             Ctrl+S: the file holds the new say and nothing else changed, Node reads it, it builds; a frame of the card
             (`reely preview`) appears with its alt text; an existing data-shape file (ice) opens and saves one edited
             title; a file with draw() code (salt) opens read-only: every field disabled, Save disabled, the file untouched
  labels     every input, select and textarea has a label (a <label for>, or aria-label / aria-labelledby); every button a name
  tab order  Tab from the top reaches every visible control of the editor and the side panel, in order; the focus ring is
             visible (an outline of 2 px or more, not only a colour)
  contrast   the theme's text colours ≥ 4.5 : 1 on every surface (computed here from the CSS variables), and every text on
             the page ≥ 4.5 : 1 (3 : 1 for large text) against the background it actually sits on
  landmarks  banner, nav, main, complementary, contentinfo; the job status is a polite live region
  shortcuts  ? opens the list of shortcuts, Esc closes it
  motion     under prefers-reduced-motion the spinner does not turn
  zoom       at 200 % (a 640 px wide window) nothing scrolls sideways
No render, no judge: the studio's heavy buttons run the command line, which has its own tests.
"""
import shutil
import sys

CONTRAST_JS = r"""() => {
  const parse = c => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,\/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; };
  const lum = ([r, g, b]) => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const bgOf = e => { const layers = []; for (let n = e; n; n = n.parentElement) { const c = parse(getComputedStyle(n).backgroundColor); if (c && c[3] > 0) { layers.push(c); if (c[3] >= 1) break; } }
    let out = parse(getComputedStyle(document.documentElement).backgroundColor) || [255, 255, 255, 1];
    for (const c of layers.reverse()) out = [0, 1, 2].map(k => c[k] * c[3] + out[k] * (1 - c[3])).concat(1);
    return out; };
  const bad = [];
  let n = 0;
  const seen = new Set();
  const all = [...document.querySelectorAll('body *')].filter(e => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden' && !e.closest('option, .swatches, iframe, .visually-hidden, [hidden]'));
  for (const e of all) {
    const own = [...e.childNodes].some(t => t.nodeType === 3 && t.textContent.trim());
    const field = /^(INPUT|SELECT|TEXTAREA)$/.test(e.tagName) && e.type !== 'checkbox' && e.type !== 'radio';
    if (!own && !field) continue;
    if (e.disabled) continue;   // WCAG 1.4.3 exempts inactive controls
    const st = getComputedStyle(e);
    const fg = parse(st.color), bg = bgOf(e);
    const size = parseFloat(st.fontSize), bold = +st.fontWeight >= 700;
    const need = size >= 24 || (bold && size >= 18.66) ? 3 : 4.5;
    const r = ratio(fg, bg);
    n++;
    if (r < need && !seen.has(e)) { seen.add(e); bad.push(`${e.tagName.toLowerCase()}${e.id ? '#' + e.id : ''} “${(e.textContent || e.value || '').trim().slice(0, 40)}” ${r.toFixed(2)} : 1 (needs ${need})`); }
  }
  return { n, bad };
}"""

LABELS_JS = r"""() => {
  const vis = e => e.getClientRects().length && !e.closest('[hidden]');
  const bad = [];
  for (const e of document.querySelectorAll('input, select, textarea')) {
    if (!vis(e) || e.type === 'hidden') continue;
    const named = (e.labels && e.labels.length && [...e.labels].some(l => l.textContent.trim())) || e.getAttribute('aria-label') || e.getAttribute('aria-labelledby');
    if (!named) bad.push(`${e.tagName.toLowerCase()}#${e.id || '?'}`);
  }
  for (const b of document.querySelectorAll('button, a[href]')) {
    if (!vis(b)) continue;
    if (!((b.getAttribute('aria-label') || b.textContent || '').trim())) bad.push(`${b.tagName.toLowerCase()}#${b.id || '?'} has no name`);
  }
  return bad;
}"""

TABBABLE_JS = r"""() => {
  const sel = 'a[href], button, input, select, textarea, summary, [tabindex]';
  const list = [...document.querySelectorAll(sel)].filter(e => e.getClientRects().length && !e.disabled && !e.closest('[hidden], dialog:not([open])')
    && e.tabIndex >= 0 && getComputedStyle(e).visibility !== 'hidden' && !(e.type === 'radio' && !e.checked));
  list.forEach((e, k) => e.dataset.tabKey = String(k));
  return list.length;
}"""


def run(h):
    sys.path.insert(0, str(h.root))
    from tools import _scenefile as SF
    from tools import studio as ST
    import build as builder

    videos, out = h.tmp / "videos", h.tmp / "out"
    videos.mkdir()
    for f in ("ice.scene.js", "ice.narration.json", "ice.narration.mp3", "salt.scene.js"):
        shutil.copy(h.root / "videos" / f, videos / f)
    studio = ST.Studio(videos=videos, out=out)
    server, url = ST.serve(studio, "127.0.0.1", 0)
    page = h.browser.new_page(viewport={"width": 1280, "height": 900})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    try:
        page.goto(url)
        page.wait_for_selector('body[data-ready="1"]', timeout=60_000)

        # ── landmarks and the theme ──
        lm = page.evaluate("""() => ({ banner: !!document.querySelector('body > header'), nav: !!document.querySelector('nav[aria-label]'), main: !!document.querySelector('main#main'),
            aside: !!document.querySelector('aside[aria-labelledby]'), footer: !!document.querySelector('body > footer'), skip: !!document.querySelector('a.skip[href="#main"]'),
            live: document.getElementById('status').getAttribute('aria-live'), lang: document.documentElement.lang, manifest: !!document.querySelector('link[rel=manifest]') })""")
        h.equal(lm, {"banner": True, "nav": True, "main": True, "aside": True, "footer": True, "skip": True, "live": "polite", "lang": "en", "manifest": True}, "landmarks, a skip link, a live status")
        theme = page.evaluate("""() => { const s = getComputedStyle(document.documentElement); const v = n => s.getPropertyValue('--' + n).trim();
            return Object.fromEntries(['bg', 'surface', 'field', 'button', 'text', 'muted', 'link', 'bad', 'good', 'accent', 'on-accent'].map(n => [n, v(n)])); }""")

        def lum(hx):
            hx = hx.lstrip("#")
            c = [int(hx[i:i + 2], 16) / 255 for i in (0, 2, 4)]
            c = [x / 12.92 if x <= 0.03928 else ((x + 0.055) / 1.055) ** 2.4 for x in c]
            return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]

        def ratio(a, b):
            x, y = lum(a), lum(b)
            return (max(x, y) + 0.05) / (min(x, y) + 0.05)
        for fg in ("text", "muted", "link", "bad", "good", "accent"):
            for bg in ("bg", "surface", "field", "button"):
                r = ratio(theme[fg], theme[bg])
                h.check(r >= 4.5, f"theme: --{fg} on --{bg} is {r:.2f} : 1 (needs 4.5)")
        h.check(ratio(theme["on-accent"], theme["accent"]) >= 4.5, "theme: the primary button's text")

        # ── a topic → three concepts → a new video, by keyboard ──
        page.focus("#topic")
        page.keyboard.type("Why is the sky blue?")
        page.keyboard.press("Enter")
        page.wait_for_selector("#concepts input[type=radio]", timeout=60_000)
        h.equal(page.evaluate("document.querySelectorAll('#concepts input[type=radio]').length"), 3, "three concepts")
        h.equal(page.evaluate("document.activeElement.name"), "concept", "the focus moves to the first concept")
        page.keyboard.press("ArrowDown")
        h.equal(page.evaluate("document.querySelector('#concepts input:checked').value"), "2", "the arrow keys pick another concept")
        h.equal(page.input_value("#video-name"), "sky-blue", "a file name from the topic")
        r = page.evaluate(CONTRAST_JS)
        h.check(not r["bad"], f"contrast on the start page ({r['n']} texts): {r['bad'][:5]}")
        page.focus("#create")
        page.keyboard.press("Enter")
        page.wait_for_selector("#scenes .card", timeout=120_000)
        scene = videos / "sky-blue.scene.js"
        h.check(scene.is_file(), "the scene file is written")
        before = scene.read_text(encoding="utf-8")
        h.check(page.evaluate("document.getElementById('banner').textContent").startswith("Draft timing"), "it says the timing is a draft")

        # ── edit a card's say and save with Ctrl+S ──
        new_say = "Sunlight looks white, but it carries every colour of the rainbow at once."
        page.focus("#s2-say")
        page.keyboard.press("Control+a")
        page.keyboard.type(new_say)
        h.check("Unsaved" in page.inner_text("#dirty"), "unsaved changes are announced in words")
        page.keyboard.press("Control+s")
        page.wait_for_function("document.getElementById('status').textContent.includes('Saved')", timeout=120_000)
        after = scene.read_text(encoding="utf-8")
        diff = [(a, b) for a, b in zip(before.splitlines(), after.splitlines()) if a != b]
        h.check(len(before.splitlines()) == len(after.splitlines()) and len(diff) == 1 and new_say in diff[0][1], f"the save changed the one say line: {diff}")
        h.equal(builder.read_script(scene)["say"][1], new_say, "Node reads the saved say")
        h.check(not SF.SceneFile.parse(after).read_only, "the saved file is still editable")
        h.check(page.evaluate("document.getElementById('problems').textContent").startswith("None"), "the saved video builds")

        # ── accessibility of the editor ──
        bad = page.evaluate(LABELS_JS)
        h.check(not bad, f"every control has a label or a name: {bad[:8]}")
        r = page.evaluate(CONTRAST_JS)
        h.check(r["n"] > 100 and not r["bad"], f"contrast in the editor ({r['n']} texts): {r['bad'][:5]}")
        n = page.evaluate(TABBABLE_JS)
        h.check(n > 100, f"the editor of ten cards has its controls: {n}")
        page.evaluate("document.activeElement && document.activeElement.blur(); window.scrollTo(0, 0)")
        page.focus("body")
        order, ring = [], None
        for _ in range(n + 40):
            page.keyboard.press("Tab")
            k = page.evaluate("document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.tabKey || null : null")
            if k is not None and (not order or order[-1] != int(k)):
                order.append(int(k))
            if ring is None and page.evaluate("document.activeElement.id") == "save":
                ring = page.evaluate("(() => { const s = getComputedStyle(document.activeElement); return [s.outlineStyle, parseFloat(s.outlineWidth)]; })()")
            if len(set(order)) >= n:
                break
        missed = sorted(set(range(n)) - set(order))
        h.check(not missed, f"Tab reaches every control ({len(set(order))} of {n}); missed: " + str(page.evaluate("ks => ks.map(k => { const e = document.querySelector(`[data-tab-key='${k}']`); return e.id || e.textContent.trim().slice(0, 30); })", missed[:8])))
        h.check(order[:len(set(order))] == sorted(order[:len(set(order))]) or sum(1 for a, b in zip(order, order[1:]) if b < a) <= 2, f"the tab order follows the page: {order[:40]}")
        h.check(ring is not None and ring[0] != "none" and ring[1] >= 2, f"the focus ring is visible: {ring}")

        # ── shortcuts ──
        page.evaluate("document.activeElement.blur()")
        page.keyboard.press("?")
        h.check(page.evaluate("document.getElementById('help').open"), "? opens the shortcuts")
        h.check("Ctrl" in page.inner_text("#help") and "Save" in page.inner_text("#help"), "the shortcuts are listed")
        page.keyboard.press("Escape")
        h.check(not page.evaluate("document.getElementById('help').open"), "Esc closes them")

        # ── the sound switches of the whole video, a label pinned to the shot ──
        page.select_option("#v-form", "on")
        page.select_option("#v-foley", "on")
        page.select_option("#s3-block", "pin")
        h.check(page.is_visible("#s3-b-to") and page.is_visible("#s3-b-text"), "a pin card has its label and what it points at")
        page.fill("#s3-b-text", "here")
        page.fill("#s3-b-at", "1.5")
        page.select_option("#s3-b-when", "land")
        page.select_option("#v-tension", "pulse")
        page.fill("#s3-tension", "0.8")
        page.keyboard.press("Control+s")
        page.wait_for_function("document.getElementById('dirty').textContent === ''", timeout=120_000)
        v = SF.SceneFile.parse(scene.read_text(encoding="utf-8")).node.value
        b3 = v["scenes"][2].get("block") or {}
        h.check(b3.get("land") == 1.5 and "at" not in b3, f"'has arrived by' writes land: {b3}")
        h.check(v.get("tension") == "pulse" and v["scenes"][2].get("tension") == 0.8, f"the curve and a card's tension: {v.get('tension')} {v['scenes'][2].get('tension')}")
        h.check(page.is_disabled("#v-lanes"), "no mix lanes: nothing to take out")
        page.select_option("#s3-block", "")
        page.select_option("#v-tension", "")
        page.fill("#s3-tension", "")
        page.keyboard.press("Control+s")
        page.wait_for_function("document.getElementById('dirty').textContent === ''", timeout=120_000)
        v = SF.SceneFile.parse(scene.read_text(encoding="utf-8")).node.value
        h.check(v.get("music") == {"form": "auto"} and v.get("foley") == "auto" and "voicescore" not in v, f"the switches write music.form and foley: {v.get('music')} {v.get('foley')}")
        h.check("tension" not in v and "tension" not in v["scenes"][2], "the tension taken out again")
        page.select_option("#v-form", "")
        page.select_option("#v-foley", "")
        page.keyboard.press("Control+s")
        page.wait_for_function("document.getElementById('dirty').textContent === ''", timeout=120_000)
        v = SF.SceneFile.parse(scene.read_text(encoding="utf-8")).node.value
        h.check("music" not in v and "foley" not in v, "switched off, the keys are gone")
        h.check(page.is_visible("#run-perfect"), "a Perfect button")

        # ── a frame of a card ──
        page.click("#s2-frame")
        page.wait_for_selector("#s2-figure img", timeout=120_000)
        alt = page.get_attribute("#s2-figure img", "alt")
        h.check(alt.startswith("A frame of scene 2") and "every colour" in alt, f"the frame has an alt text with the narration: {alt}")
        h.check((out / "sky-blue" / "studio" / "scene-2.png").is_file(), "the frame is in the studio's folder")
        h.check("finished" in page.inner_text("#status"), "the job's end is announced")
        h.check("reely preview" in page.inner_text("#log"), "the job's command line is in its log")

        # ── an existing file in the data shape ──
        page.select_option("#open-video", "ice")
        page.wait_for_function("document.getElementById('editor-h').textContent.includes('Ice')", timeout=60_000)
        ice_before = (videos / "ice.scene.js").read_text(encoding="utf-8")
        h.equal(page.input_value("#s3-say"), SF.SceneFile.parse(ice_before).node.value["scenes"][2]["say"], "ice: a card shows the scene's say")
        page.fill("#s4-title", "Colder means *nearer.*")
        page.click("#save")
        page.wait_for_function("document.getElementById('status').textContent.includes('Saved')", timeout=120_000)
        ice_after = (videos / "ice.scene.js").read_text(encoding="utf-8")
        d = [(a, b) for a, b in zip(ice_before.splitlines(), ice_after.splitlines()) if a != b]
        h.check(len(d) == 1 and "nearer" in d[0][1], f"ice: one title line changed: {d}")

        # ── a file with draw() code: read-only ──
        salt_before = (videos / "salt.scene.js").read_bytes()
        page.select_option("#open-video", "salt")
        page.wait_for_function("document.getElementById('banner').textContent.includes('Read-only')", timeout=60_000)
        ro = page.evaluate("""() => ({ enabled: [...document.querySelectorAll('#editor input, #editor select, #editor textarea')].filter(e => !e.disabled).map(e => e.id),
            save: document.getElementById('save').disabled, source: !document.getElementById('source').hidden })""")
        h.check(not ro["enabled"] and ro["save"] and ro["source"], f"salt is read-only: {ro}")
        h.check("draw" in page.inner_text("#banner"), "the banner says why (draw code)")
        page.keyboard.press("Control+s")
        page.wait_for_timeout(300)
        h.check((videos / "salt.scene.js").read_bytes() == salt_before, "salt is untouched")

        # ── reduced motion and 200 % zoom ──
        page.emulate_media(reduced_motion="reduce")
        anim = page.evaluate("(() => { const s = document.createElement('span'); s.className = 'spinner'; document.body.append(s); const a = getComputedStyle(s).animationName; s.remove(); return a; })()")
        h.equal(anim, "none", "no spinning under prefers-reduced-motion")
        z = h.browser.new_page(viewport={"width": 640, "height": 450}, device_scale_factor=2)
        try:
            z.goto(url + "?open=sky-blue")
            z.wait_for_selector("#scenes .card", timeout=60_000)
            w = z.evaluate("[document.documentElement.scrollWidth, innerWidth]")
            h.check(w[0] <= w[1], f"at 200 % nothing scrolls sideways: {w}")
            z.screenshot(path=str(h.out("studio-200.png")))
        finally:
            z.close()
        page.screenshot(path=str(h.out("studio.png")))
        h.check(not errors, f"no page error: {errors[:3]}")
    finally:
        page.close()
        server.shutdown()
