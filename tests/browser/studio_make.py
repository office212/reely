"""
studio_make — the studio's primary flow in a real browser (tools/studio.py, studio/, tools/_studiomake.py), the fast version:

  start      the start page: the question, Make my video, the choices (a gallery of looks with thumbnails — isometric,
             swiss and glass among them —, palette swatches, the frame, the length, the loop, the voice said in words,
             music, effects, captions), an empty project list that says so; a look that cannot draw the frame is said
  make       a topic and four own sentences → Make my video (no voice: timing only; until the fast proxy; no perfect):
             the scene file is written (the look, the square frame, one-word captions), the progress view shows the
             steps, a percent and an ETA while it runs, every step ends done, and the proxy plays in the page
  cards      the cards of the new video: a block, a camera move and a cut on each, no two neighbours alike; Another
             layout changes one card's picture and nothing else; Undo puts it back, Redo brings it again; the cut and
             camera pickers write `transition` and `camera`; saving as you go writes the file without Ctrl+S
  projects   back on the start page the video is in the list, opened again with a click
  a11y       labels on every control and contrast ≥ 4.5 : 1 on the start page, the progress view and the editor; at a
             phone's width (390 px) nothing scrolls sideways
Screenshots of the main screens → out/selftest/studio_make/ (docs/quality/batch2-studio/ keeps a set).
The whole pipeline — a voice, perfect, the full render, the delivery file — is studio_flow.py (SLOW).
"""
import sys


def run(h):
    sys.path.insert(0, str(h.root))
    from tools import _scenefile as SF
    from tools import studio as ST
    sys.path.insert(0, str(h.root / "tests" / "browser"))
    import studio as base  # the label and contrast probes of the first studio test

    videos, out = h.tmp / "videos", h.tmp / "out"
    videos.mkdir()
    studio = ST.Studio(videos=videos, out=out)
    server, url = ST.serve(studio, "127.0.0.1", 0)
    page = h.browser.new_page(viewport={"width": 1280, "height": 900})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" and "404" not in m.text else None)
    page.on("dialog", lambda d: d.accept())
    try:
        page.goto(url)
        page.wait_for_selector('body[data-ready="1"]', timeout=60_000)

        # ── the start page ──
        looks = page.evaluate("[...document.querySelectorAll('input[name=c-style]')].map(e => e.value)")
        h.check({"isometric", "swiss", "glass", "flat"} <= set(looks) and looks[0] == "", f"the gallery of looks, the director's pick first: {looks[:6]}")
        page.wait_for_function("[...document.querySelectorAll('#c-style img')].every(i => i.complete && i.naturalWidth > 0)", timeout=30_000)
        h.check(page.evaluate("document.querySelectorAll('#c-style img').length") >= 18, "a thumbnail of every look")
        h.check(page.evaluate("document.querySelectorAll('#c-palette .swatches').length") >= 8, "palette swatches")
        h.equal(page.evaluate("[...document.querySelectorAll('input[name=c-length]')].map(e => e.value)"), ["", "15", "30", "60", "90"], "the lengths")
        h.equal(page.evaluate("[...document.querySelectorAll('input[name=c-aspect]')].map(e => e.value)"), ["9:16", "16:9", "1:1"], "the frames")
        hint = page.inner_text("#c-voice-hint")
        h.check(("installed" in hint and "Kokoro" in hint) or "espeak" in hint, f"the page says which voice will speak: {hint}")
        h.check(page.is_hidden("#c-preset-box") == (studio.catalog()["voices"]["presets"] is None) and page.is_hidden("#c-genre-box") == (studio.catalog()["voices"]["genres"] is None),
                "the preset and genre selectors show only when the command line has them")
        h.check("No video yet" in page.inner_text("#projects"), "an empty project list says so")
        bad = page.evaluate(base.LABELS_JS)
        h.check(not bad, f"start: every control has a label or a name: {bad[:8]}")
        r = page.evaluate(base.CONTRAST_JS)
        h.check(r["n"] > 60 and not r["bad"], f"start: contrast ({r['n']} texts): {r['bad'][:5]}")
        page.screenshot(path=str(h.out("1-start.png")), full_page=True)

        page.check("#c-style-woodcut")
        page.check("#c-aspect-1_1")
        h.check("9:16 frame only" in page.inner_text("#c-aspect-hint"), "a look that cannot draw the frame is said at once")
        page.fill("#topic", "Why does ice float?")
        page.click("#make")
        page.wait_for_function("document.getElementById('start-status').textContent.includes('9:16')", timeout=10_000)
        h.check(not list(videos.glob("*.scene.js")), "…and nothing is written")

        # ── make my video ──
        page.check("#c-style-glass")
        page.check("#c-length-15")
        page.select_option("#c-voice", "estimate")
        page.fill("#c-script", "Why does ice float on water?\nAlmost every solid *sinks* in its own liquid.\nBut water locks into open hexagons as it freezes.\nSo ice is lighter, and it floats.")
        h.check("4 scenes" in page.inner_text("#c-length-hint"), "the length hint counts the user's sentences")
        # the fast version: until the proxy, without perfect (the page's button runs the whole pipeline: studio_flow.py)
        page.evaluate("""() => { const f = window.fetch; window.fetch = (u, o) => { if (String(u).endsWith('/api/make')) { const b = JSON.parse(o.body); b.run.until = 'proxy'; b.run.perfect = false; o = Object.assign({}, o, { body: JSON.stringify(b) }); } return f(u, o); }; }""")
        page.click("#make")
        page.wait_for_selector("#progress:not([hidden])", timeout=120_000)
        scene = videos / "ice-float.scene.js"
        h.check(scene.is_file(), "the scene file is written")
        sf = SF.SceneFile.parse(scene.read_text(encoding="utf-8"))
        v = sf.node.value
        h.check(sf.meta.get("style") == "glass" and sf.meta.get("aspect") == "1:1" and v.get("captionStyle") == "word" and len(v["scenes"]) == 4, f"…with the choices: {sf.meta}")
        h.equal(page.evaluate("document.activeElement.id"), "progress-h", "the focus moves to the progress view")
        seen = page.evaluate("""() => new Promise(res => { const seen = { eta: false, pct: [], steps: new Set(), n: 0 };
            const t = setInterval(() => { const st = document.getElementById('progress-h').textContent; seen.n++;
              if (/left/.test(document.getElementById('p-eta').textContent)) seen.eta = true;
              seen.pct.push(+document.getElementById('p-bar').value);
              const run = document.querySelector('.p-step.is-running .p-label'); if (run) seen.steps.add(run.textContent);
              if (!/^Making/.test(st) || seen.n > 2400) { clearInterval(t); res({ eta: seen.eta, pct: seen.pct, steps: [...seen.steps], head: st }); } }, 250); })""")
        h.equal(seen["head"], "Your fast look is ready", "the pipeline ends ready — at the fast proxy, as asked")
        h.check(seen["eta"] and len(seen["steps"]) >= 2 and seen["pct"] == sorted(seen["pct"]) and seen["pct"][-1] == 100, f"while it ran: an ETA, the steps, a percent that only grows: {seen['steps']} {seen['pct'][:3]}…{seen['pct'][-3:]}")
        steps = page.evaluate("[...document.querySelectorAll('#p-steps .p-step')].map(e => e.textContent)")
        h.check(len(steps) == 4 and all("done" in s for s in steps), f"every step says done: {steps}")
        page.wait_for_selector("#p-proxy video", timeout=30_000)
        page.wait_for_function("(() => { const v = document.querySelector('#p-proxy video'); return v && v.readyState >= 1 && v.videoWidth > 0; })()", timeout=30_000)
        dims = page.evaluate("(() => { const v = document.querySelector('#p-proxy video'); return [v.videoWidth, v.videoHeight, Math.round(v.duration)]; })()")
        h.check(dims[0] == dims[1] and dims[2] >= 8, f"the square proxy plays in the page: {dims}")
        h.check((out / "ice-float" / "ice-float.proxy.mp4").is_file() and page.is_visible("#p-again") and page.is_hidden("#p-cancel"), "the proxy is on disk; Make it again is offered")
        # only the proxy exists: the page says so and what to do next — never "Download the video", which is not there
        page.wait_for_function("/fast look is ready/.test(document.getElementById('status').textContent)", timeout=30_000)
        said = page.inner_text("#status") + " " + page.inner_text("#p-proxy figcaption") + " " + page.inner_text("#p-state")
        h.check("Download the video" not in said and "still being made" not in said and "full video is not" in said and "Fast proxy only" in said and page.is_hidden("#p-result"),
                f"a run that stops at the proxy says what exists and what to do next: {said}")
        page.evaluate("window.scrollTo(0, 0)")
        page.screenshot(path=str(h.out("2-ready.png")))
        r = page.evaluate(base.CONTRAST_JS)
        h.check(not r["bad"], f"progress and editor: contrast ({r['n']} texts): {r['bad'][:5]}")
        bad = page.evaluate(base.LABELS_JS)
        h.check(not bad, f"editor: every control has a label or a name: {bad[:8]}")

        # ── the cards ──
        sc = v["scenes"]
        h.check(all(a["block"]["type"] != b["block"]["type"] and a.get("camera") != b.get("camera") for a, b in zip(sc, sc[1:])) and all(s.get("camera") for s in sc),
                f"a block and a camera move on each card, no two neighbours alike: {[(s['block']['type'], s.get('camera')) for s in sc]}")
        h.equal(page.input_value("#s2-camera"), sc[1]["camera"], "a card shows its camera move")
        h.equal(page.input_value("#s2-cut"), sc[1]["transition"]["type"], "…and its cut")
        h.check(page.evaluate("getComputedStyle(document.querySelector('#s2-cut').closest('.field').querySelector('.cut-demo .new')).animationName") != "none", "the cut has a small moving preview")
        before = page.input_value("#s3-block")
        page.click("#s3-relayout")
        page.wait_for_function(f"document.getElementById('s3-block').value !== {before!r}", timeout=30_000)
        h.check("now shows" in page.inner_text("#status"), "another layout is announced")
        h.equal(page.input_value("#s3-say"), sc[2]["say"], "the sentence stays")
        page.wait_for_function("!document.getElementById('undo').disabled", timeout=5_000)
        page.click("#undo")
        h.equal(page.input_value("#s3-block"), before, "Undo puts the layout back")
        page.click("#redo")
        h.check(page.input_value("#s3-block") != before, "Redo brings it again")
        page.select_option("#s2-cut", "curl")
        page.select_option("#s2-camera", "whip")
        page.select_option("#v-captions", "")
        page.wait_for_function("document.getElementById('dirty').textContent.includes('Saved as you go')", timeout=60_000)
        v2 = SF.SceneFile.parse(scene.read_text(encoding="utf-8")).node.value
        h.check(v2["scenes"][1]["transition"] == {"type": "curl"} and v2["scenes"][1]["camera"] == "whip" and "captionStyle" not in v2, f"saved as you go: the cut, the move, the captions: {v2['scenes'][1].get('transition')} {v2['scenes'][1].get('camera')}")
        h.check(v2["scenes"][2]["block"]["type"] != sc[2]["block"]["type"] and v2["scenes"][2]["say"] == sc[2]["say"], "…and the new layout")
        h.check(page.evaluate("document.getElementById('problems').textContent").startswith("None"), "the edited video builds")
        h.check(page.is_visible("#s1-figure") and page.is_visible("#variants-open") and page.is_visible("#make-existing"), "the toolbar: make, variants")
        page.locator("#scenes").scroll_into_view_if_needed()
        page.screenshot(path=str(h.out("3-cards.png")))

        # ── the project list ──
        page.click("#new-video")
        page.wait_for_selector("#projects .project", timeout=30_000)
        h.check("glass" in page.inner_text("#projects") and "4 scenes" in page.inner_text("#projects"), f"the video is in the list: {page.inner_text('#projects')}")
        page.click("#projects .project")
        page.wait_for_selector("#scenes .card", timeout=60_000)
        h.equal(page.inner_text("#progress-h"), "Your fast look is ready", "opened again, it still shows the run")

        # ── a phone ──
        z = h.browser.new_page(viewport={"width": 390, "height": 800})
        try:
            z.goto(url)
            z.wait_for_selector('body[data-ready="1"]', timeout=60_000)
            w = z.evaluate("[document.documentElement.scrollWidth, innerWidth]")
            h.check(w[0] <= w[1], f"a phone's width: the start page does not scroll sideways: {w}")
            z.screenshot(path=str(h.out("4-phone-start.png")))
            z.goto(url + "?open=ice-float")
            z.wait_for_selector("#scenes .card", timeout=60_000)
            w = z.evaluate("[document.documentElement.scrollWidth, innerWidth]")
            h.check(w[0] <= w[1], f"…nor the editor: {w}")
            z.screenshot(path=str(h.out("5-phone-editor.png")))
        finally:
            z.close()
        h.check(not errors, f"no page error: {errors[:3]}")
    finally:
        page.close()
        server.shutdown()
